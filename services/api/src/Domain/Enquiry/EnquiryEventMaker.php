<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Audit\Auditor;
use App\Domain\Enquiry\Model\EnquiryViewer;
use App\Domain\Event\EventCreator;
use App\Domain\Event\Interfaces\EventDeletedInterface;
use App\Domain\Event\People\EventPeople;
use App\Entity\Enquiry;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\EnquiryStatus;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Http\Exception\ApiException;
use App\Repository\EnquiryRepository;
use App\Repository\MembershipRepository;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** An Open enquiry made into a Draft event (sc-31232): the event is New event's, the enquiry turns Won and links to it, and deleting the event sends it back to Open. */
final readonly class EnquiryEventMaker implements EventDeletedInterface
{
    public const string WON = 'enquiry.won';
    public const string EVENT_DELETED = 'enquiry.event_deleted';
    public const string MADE_FROM_ENQUIRY = 'event.made_from_enquiry';

    public function __construct(
        private EventCreator $eventCreator,
        private EventPeople $eventPeople,
        private EnquiryRules $enquiryRules,
        private EnquiryRepository $enquiryRepository,
        private MembershipRepository $membershipRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    /**
     * Refused 403 to a Member and `enquiry_not_open` (409) once it is Won or Lost, before anything is created.
     *
     * @param array{name: ?string, type: ?string, startsAt: ?string, endsAt: ?string, timeZone: ?string, currency: ?string, venue: array{name?: ?string, address?: ?string, addressId?: ?string}|null, arrivalNote?: ?string, hosts?: list<string>} $fields
     */
    public function make(Enquiry $enquiry, EnquiryViewer $viewer, array $fields, ?string $leadId): Event
    {
        if (!$viewer->manages) {
            throw ApiException::forbidden('enquiries.create_event_refused');
        }

        return $this->entityManager->wrapInTransaction(function () use ($enquiry, $viewer, $fields, $leadId): Event {
            $this->entityManager->refresh($enquiry, LockMode::PESSIMISTIC_WRITE);

            if (EnquiryStatus::Open !== $enquiry->getStatus() || null !== $enquiry->getErasedAt()) {
                throw new ApiException(ErrorCode::EnquiryNotOpen, 'enquiries.closed_meanwhile');
            }

            $lead = null === $leadId ? null : $this->lead($enquiry->getOrganisation(), $leadId);
            $event = $this->eventCreator->create($enquiry->getOrganisation(), $viewer->user, $fields);

            $this->auditor->byHand(function () use ($enquiry, $viewer, $event, $lead): void {
                $this->madeFromEnquiry($enquiry, $viewer, $event, $lead);
            });
            $this->entityManager->flush();

            return $event;
        });
    }

    /** Back to Open, its 12 months and their warning running from today (sc-31235). */
    public function deleted(Event $event, User $by, DateTimeImmutable $at): void
    {
        $enquiry = $this->enquiryRepository->findOneBy(['event' => $event]);

        if (null === $enquiry) {
            return;
        }

        $enquiry->setEvent(null);
        $enquiry->setStatus(EnquiryStatus::Open);
        $enquiry->setClosedAt(null);
        $enquiry->setEventDeletedAt($at);
        $enquiry->setChangedAt($at);
        $this->auditor->record(self::EVENT_DELETED, 'Enquiry', $enquiry->getId(), Actor::User, $by->getId(), $by->getName(), [
            'status' => [EnquiryStatus::Won->value, EnquiryStatus::Open->value],
            'event' => [$event->getId()->toRfc4122(), null],
        ], $at);
    }

    /** @return list<Membership> who may be made the event's Lead: the organisation's active Members, as Owners and Admins already see every event */
    public function leadsIn(Organisation $organisation): array
    {
        return Vec\filter($this->membershipRepository->findActiveIn($organisation), self::mayLead(...));
    }

    /** The Member the enquiry is assigned to, while they may lead; nobody otherwise. */
    public function proposedLead(Enquiry $enquiry): ?Membership
    {
        $assigned = $enquiry->getAssignedTo();

        return null !== $assigned && self::mayLead($assigned) ? $assigned : null;
    }

    private static function mayLead(Membership $membership): bool
    {
        return MembershipStatus::Active === $membership->getStatus() && SeededRole::Member === $membership->getRole()->getSeededAs();
    }

    private function lead(Organisation $organisation, string $leadId): Membership
    {
        $membership = Uuid::isValid($leadId) ? $this->membershipRepository->findOneBy(['id' => $leadId, 'organisation' => $organisation]) : null;

        return null !== $membership && self::mayLead($membership)
            ? $membership
            : throw ApiException::validation([$this->enquiryRules->violation('lead', 'validation.enquiry_lead_invalid')]);
    }

    /** Making it from this enquiry, its Won and its Lead are what the person chose, whatever the assistant proposed for the event (sc-166062). */
    private function madeFromEnquiry(Enquiry $enquiry, EnquiryViewer $viewer, Event $event, ?Membership $lead): void
    {
        if (null !== $lead) {
            $this->eventPeople->add($event, $lead->getId()->toRfc4122(), EventRole::Lead, null, $viewer->user);
        }

        $now = $this->clock->now();
        $event->setMadeFromEnquiryId($enquiry->getId());
        $enquiry->setStatus(EnquiryStatus::Won);
        $enquiry->setEvent($event);
        $enquiry->setEventDeletedAt(null);
        $enquiry->setClosedAt($now);
        $enquiry->setChangedAt($now);
        $this->auditor->record(self::MADE_FROM_ENQUIRY, 'Event', $event->getId(), Actor::User, $viewer->user->getId(), $viewer->user->getName(), [
            'enquiry' => [null, $enquiry->getId()->toRfc4122()],
        ]);
        $this->auditor->record(self::WON, 'Enquiry', $enquiry->getId(), Actor::User, $viewer->user->getId(), $viewer->user->getName(), [
            'status' => [EnquiryStatus::Open->value, EnquiryStatus::Won->value],
            'event' => [null, $event->getId()->toRfc4122()],
        ]);
    }
}
