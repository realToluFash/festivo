<?php

declare(strict_types=1);

namespace App\Domain\Billing\PlanAsk;

use App\Domain\Billing\Interfaces\HardLimitsInterface;
use App\Domain\Billing\PlanAsk\Mail\PlanAskMailer;
use App\Domain\Billing\PlanAsk\Model\AskedBy;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\CatalogueLimit;
use App\Enum\ErrorCode;
use App\Enum\InvitationStatus;
use App\Enum\MembershipStatus;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Http\Exception\ApiException;
use App\Repository\EventRepository;
use App\Repository\InvitationRepository;
use App\Repository\MembershipRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psr\Clock\ClockInterface;
use Symfony\Component\RateLimiter\RateLimiterFactoryInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Ask an owner (sc-100169): somebody refused by a plan limit has each owner emailed the link to Compare plans. */
final readonly class PlanAsks
{
    /** The limits a refusal can name; the ceiling is no plan's limit. */
    private const array LIMITS = [
        CatalogueLimit::LiveEvents,
        CatalogueLimit::GuestsPerEvent,
        CatalogueLimit::TeamSeats,
    ];

    public function __construct(
        private EntityManagerInterface $entityManager,
        private MembershipDirectoryInterface $membershipDirectory,
        private MembershipRepository $membershipRepository,
        private InvitationRepository $invitationRepository,
        private EventRepository $eventRepository,
        private HardLimitsInterface $hardLimits,
        private PlanAskMailer $planAskMailer,
        private RateLimiterFactoryInterface $planAskLimiter,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    /** @return int how many owners the email was queued to */
    public function send(Uuid $organisationId, User $by, string $limit, ?string $eventId): int
    {
        $organisation = $this->entityManager->find(Organisation::class, $organisationId);

        if (null === $organisation || $organisation->isDeleted()) {
            throw ApiException::forbidden();
        }

        $asker = $this->asker($organisation, $by);
        $met = $this->limit($limit);

        // An invitee is refused at acceptance, which only the team seats do.
        if ($asker->invitee && CatalogueLimit::TeamSeats !== $met) {
            throw ApiException::forbidden();
        }

        $event = CatalogueLimit::GuestsPerEvent === $met ? $this->event($organisation, $by, $eventId) : null;
        $budget = $this->planAskLimiter->create($by->getId()->toRfc4122() . ':' . $organisationId->toRfc4122());

        $sent = $this->entityManager->wrapInTransaction(function () use (
            $organisation,
            $asker,
            $met,
            $event,
            $budget,
        ): int|ApiException {
            $standing = $this->hardLimits->standing($organisation, $met, $event);

            // A plan with no such limit has no figures to put in the email, so nobody is sent it.
            if (null === $standing['allowed']) {
                return 0;
            }

            $recipients = $this->recipients($organisation);

            if ([] === $recipients) {
                return 0;
            }

            // Spent only once there is somebody to email, so an ask that sends nothing costs nothing.
            $spent = $budget->consume();

            if (!$spent->isAccepted()) {
                // Returned, not thrown: a throw inside the transaction closes the entity manager.
                return ApiException::tooManyAttempts('limits.plan_ask', $spent->getRetryAfter());
            }

            foreach ($recipients as [$owner, $address]) {
                $this->planAskMailer->send(
                    $owner,
                    $address,
                    $organisation,
                    $asker,
                    $met,
                    $standing['plan'],
                    $standing['used'],
                    $standing['allowed'],
                    $event,
                );
            }

            return Iter\count($recipients);
        });

        if ($sent instanceof ApiException) {
            throw $sent;
        }

        return $sent;
    }

    /** @return list<array{User, string}> each active owner with an address to send to */
    private function recipients(Organisation $organisation): array
    {
        $recipients = [];

        foreach ($this->membershipRepository->findOwnersIn($organisation) as $owner) {
            $address = $owner->getUser()->getPrimaryEmailAddress()?->getAddress();

            if (MembershipStatus::Active === $owner->getStatus() && null !== $address) {
                $recipients[] = [$owner->getUser(), $address];
            }
        }

        return $recipients;
    }

    private function asker(Organisation $organisation, User $by): AskedBy
    {
        if (null !== $this->membershipDirectory->grantsIn($by, $organisation->getId())) {
            return AskedBy::member($by->getName());
        }

        foreach ($by->getEmailAddresses() as $address) {
            if (!$address->isVerified()) {
                continue;
            }

            $invitation = $this->invitationRepository->findPending($organisation, $address->getAddress());

            if (null !== $invitation && InvitationStatus::Pending === $invitation->getStatusAt($this->clock->now())) {
                return AskedBy::invitee($invitation->getEmail());
            }
        }

        throw ApiException::forbidden();
    }

    private function limit(string $limit): CatalogueLimit
    {
        $met = CatalogueLimit::tryFrom($limit);

        if (null === $met || !Iter\contains(self::LIMITS, $met)) {
            throw $this->invalid('limit', 'validation.plan_ask_limit');
        }

        return $met;
    }

    /** One the sender cannot open reads the same as one that does not exist. */
    private function event(Organisation $organisation, User $by, ?string $eventId): Event
    {
        if (null !== $eventId && Uuid::isValid($eventId)) {
            $id = Uuid::fromString($eventId);
            $event = $this->eventRepository->find($id);

            if (
                null !== $event
                && $event->getOrganisation()->getId()->equals($organisation->getId())
                && true === $this->membershipDirectory->grantsOnEvent($by, $organisation->getId(), $id)?->holds(
                    Permission::EventsRead,
                )
            ) {
                return $event;
            }
        }

        throw $this->invalid('eventId', 'validation.plan_ask_event');
    }

    private function invalid(string $field, string $message): ApiException
    {
        return ApiException::validation([[
            'propertyPath' => $field,
            'message' => $this->translator->trans($message),
            'code' => ErrorCode::ValidationFailed->value,
        ]]);
    }
}
