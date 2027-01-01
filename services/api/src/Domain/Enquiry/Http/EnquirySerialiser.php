<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Http;

use App\Domain\Enquiry\EnquiryEventMaker;
use App\Domain\Enquiry\EnquiryRetention;
use App\Domain\Enquiry\Model\EnquiryViewer;
use App\Domain\User\TimeZone\TimeZoneList;
use App\Entity\Consultation;
use App\Entity\Enquiry;
use App\Entity\EnquiryNote;
use App\Entity\Membership;
use App\Enum\EnquiryStatus;
use App\Locale\Money;
use App\Locale\SupportedLocales;
use App\Repository\ConsultationRepository;
use App\Repository\EnquiryNoteRepository;
use DateTimeImmutable;
use DateTimeInterface;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** An enquiry as both clients read it (sc-31226): what the viewer may do with it travels with it, so neither client works out a rule of its own. */
final readonly class EnquirySerialiser
{
    public function __construct(
        private EnquiryNoteRepository $enquiryNoteRepository,
        private ConsultationRepository $consultationRepository,
        private EnquiryRetention $enquiryRetention,
        private ClockInterface $clock,
        private EnquiryEventMaker $enquiryEventMaker,
    ) {
    }

    /** @return array<string, mixed> a row of the list, with its Next consultation when the list is Open; an erased one has no client and only its date's month (sc-31235) */
    public function listRow(Enquiry $enquiry, EnquiryViewer $viewer, ?Consultation $next = null): array
    {
        $erasedAt = $enquiry->getErasedAt();
        $date = $enquiry->getDate();

        return [
            'nextConsultation' => null === $next ? null : ['startsAt' => $next->getStartsAt()->setTimezone(new DateTimeZone('UTC'))->format(DateTimeInterface::ATOM), 'timeZone' => $next->getTimeZone()],
            'id' => $enquiry->getId()->toRfc4122(),
            'status' => $enquiry->getStatus()->value,
            'clientName' => $enquiry->getClientName(),
            'eventType' => $enquiry->getEventType()?->value,
            'date' => null === $erasedAt ? $date?->format('Y-m-d') : null,
            'month' => null === $erasedAt ? null : $date?->format('Y-m'),
            'assignedTo' => $this->assigneeOf($enquiry->getAssignedTo(), $viewer),
            'changedAt' => $enquiry->getChangedAt()->format(DateTimeInterface::ATOM),
            'erasedAt' => $erasedAt?->format(DateTimeInterface::ATOM),
            'erasesOn' => $this->enquiryRetention->warnsOf($enquiry, $viewer->zone())?->format('Y-m-d'),
        ];
    }

    /** @return array<string, mixed> the whole page, notes newest first */
    public function enquiryPage(Enquiry $enquiry, EnquiryViewer $viewer): array
    {
        $minor = $enquiry->getBudgetMinor();
        $currency = $enquiry->getBudgetCurrency();
        $phone = $enquiry->getPhone();
        $lostReason = $enquiry->getLostReason();
        $erasedAt = $enquiry->getErasedAt();
        $now = $this->clock->now();
        $consultations = $this->consultationRepository->findOn($enquiry);
        $next = Iter\search($consultations, static fn (Consultation $one): bool => $one->isAhead($now));
        $reads = $viewer->sees($enquiry);
        $edits = $reads && null === $erasedAt;
        $status = $enquiry->getStatus();
        $event = EnquiryStatus::Won === $status ? $enquiry->getEvent() : null;
        $opensEvent = $viewer->manages && EnquiryStatus::Open === $status && null === $erasedAt;

        return [
            ...$this->listRow($enquiry, $viewer, $next),
            'phone' => null === $phone ? null : ['number' => $phone, 'countryCode' => $enquiry->getPhoneCountryCode()],
            'email' => $enquiry->getEmail(),
            'bestWay' => $enquiry->getBestWay()?->value,
            'guests' => $enquiry->getGuests(),
            'where' => $enquiry->getWhere(),
            'budget' => null === $minor || null === $currency ? null : ['amount' => Money::written($minor, $currency), 'currency' => $currency],
            'foundVia' => $enquiry->getFoundVia()?->value,
            'lost' => null === $lostReason ? null : ['reason' => $lostReason->value, 'line' => $enquiry->getLostLine()],
            'createdAt' => $enquiry->getCreatedAt()->format(DateTimeInterface::ATOM),
            'closedAt' => $enquiry->getClosedAt()?->format(DateTimeInterface::ATOM),
            'notes' => $reads ? Vec\map($this->enquiryNoteRepository->findOn($enquiry), fn (EnquiryNote $note): array => $this->note($note, $viewer)) : [],
            'consultations' => Vec\map($consultations, fn (Consultation $one): array => $this->consultation($one, $viewer, $edits, $one === $next, $now)),
            'event' => null === $event ? null : ['id' => $event->getId()->toRfc4122(), 'name' => $event->getName()],
            'eventDeleted' => EnquiryStatus::Open === $status && null !== $enquiry->getEventDeletedAt(),
            'proposedLead' => $opensEvent ? $this->assigneeOf($this->enquiryEventMaker->proposedLead($enquiry), $viewer) : null,
            'readsAsLeader' => !$reads,
            'may' => [
                'edit' => $edits,
                'assign' => $viewer->manages && null === $erasedAt,
                'delete' => $viewer->manages && EnquiryStatus::Won !== $status,
                'book' => $edits && EnquiryStatus::Open === $status,
                'chooseLeader' => $viewer->manages && null === $erasedAt,
                'createEvent' => $opensEvent,
            ],
        ];
    }

    /** @return array<string, mixed> its status read at `$now`: Next, Booked, Held from its start, or Cancelled for good; `told` is the message Tell {client} writes, null where it is not offered (sc-37133) */
    public function consultation(Consultation $consultation, EnquiryViewer $viewer, bool $edits, bool $isNext, DateTimeImmutable $now): array
    {
        $status = match (true) {
            $consultation->isCancelled() => 'cancelled',
            $consultation->isHeld($now) => 'held',
            $isNext => 'next',
            default => 'booked',
        };

        return [
            'id' => $consultation->getId()->toRfc4122(),
            'startsAt' => $consultation->getStartsAt()->setTimezone(new DateTimeZone('UTC'))->format(DateTimeInterface::ATOM),
            'endsAt' => $consultation->getEndsAt()->setTimezone(new DateTimeZone('UTC'))->format(DateTimeInterface::ATOM),
            'timeZone' => $consultation->getTimeZone(),
            'minutes' => $consultation->getMinutes(),
            'how' => $consultation->getHow()->value,
            'where' => $consultation->getWhere(),
            'link' => $consultation->getLink(),
            'ledBy' => $this->assigneeOf($consultation->getLedBy(), $viewer),
            'status' => $status,
            'told' => $consultation->hasEnquiry() && null === $consultation->getEnquiry()->getErasedAt() ? $consultation->toldAs($now)?->value : null,
            'cities' => Dict\from_keys(SupportedLocales::ALL, static fn (string $locale): string => TimeZoneList::cityIn($consultation->getTimeZone(), $locale)),
            'may' => ['change' => $edits && $consultation->isAhead($now)],
        ];
    }

    /** @return array<string, mixed> */
    public function note(EnquiryNote $note, EnquiryViewer $viewer): array
    {
        $author = $note->getAuthor();

        return [
            'id' => $note->getId()->toRfc4122(),
            'text' => $note->getText(),
            'author' => null === $author ? null : ['name' => $author->getName(), 'you' => $author->getId()->equals($viewer->user->getId())],
            'writtenAt' => $note->getWrittenAt()->format(DateTimeInterface::ATOM),
            'editedAt' => $note->getEditedAt()?->format(DateTimeInterface::ATOM),
        ];
    }

    /** @return ?array{membershipId: string, name: string, you: bool} null is Not assigned */
    public function assigneeOf(?Membership $membership, EnquiryViewer $viewer): ?array
    {
        return null === $membership ? null : [
            'membershipId' => $membership->getId()->toRfc4122(),
            'name' => $membership->getUser()->getName(),
            'you' => $membership->getId()->equals($viewer->membership->getId()),
        ];
    }
}
