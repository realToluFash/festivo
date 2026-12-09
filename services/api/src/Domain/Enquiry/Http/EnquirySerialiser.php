<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Http;

use App\Domain\Enquiry\EnquiryRetention;
use App\Domain\Enquiry\Model\EnquiryViewer;
use App\Entity\Enquiry;
use App\Entity\EnquiryNote;
use App\Entity\Membership;
use App\Enum\EnquiryStatus;
use App\Locale\Money;
use App\Repository\EnquiryNoteRepository;
use DateTimeInterface;
use Psl\Vec;

/** An enquiry as both clients read it (sc-31226): what the viewer may do with it travels with it, so neither client works out a rule of its own. */
final readonly class EnquirySerialiser
{
    public function __construct(
        private EnquiryNoteRepository $enquiryNoteRepository,
        private EnquiryRetention $enquiryRetention,
    ) {
    }

    /** @return array<string, mixed> a row of the list; an erased one has no client and only its date's month (sc-31235) */
    public function listRow(Enquiry $enquiry, EnquiryViewer $viewer): array
    {
        $erasedAt = $enquiry->getErasedAt();
        $date = $enquiry->getDate();

        return [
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

        return [
            ...$this->listRow($enquiry, $viewer),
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
            'notes' => Vec\map($this->enquiryNoteRepository->findOn($enquiry), fn (EnquiryNote $note): array => $this->note($note, $viewer)),
            'may' => [
                'edit' => $viewer->sees($enquiry) && null === $erasedAt,
                'assign' => $viewer->manages && null === $erasedAt,
                'delete' => $viewer->manages && EnquiryStatus::Won !== $enquiry->getStatus(),
            ],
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
