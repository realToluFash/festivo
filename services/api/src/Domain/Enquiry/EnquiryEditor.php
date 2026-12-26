<?php

declare(strict_types=1);

namespace App\Domain\Enquiry;

use App\Audit\Auditor;
use App\Deletion\DeletionRecorder;
use App\Domain\Enquiry\Consultation\ConsultationEditor;
use App\Domain\Enquiry\Model\EnquiryFields;
use App\Domain\Enquiry\Model\EnquiryViewer;
use App\Entity\Enquiry;
use App\Entity\EnquiryNote;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Enum\Actor;
use App\Enum\EnquiryLostReason;
use App\Enum\EnquiryStatus;
use App\Enum\ErrorCode;
use App\Enum\MembershipStatus;
use App\Enum\RecordedDeletionKind;
use App\Http\Exception\ApiException;
use App\Locale\Money;
use App\Repository\EnquiryNoteRepository;
use App\Repository\MembershipRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** @phpstan-import-type TypedEnquiry from EnquiryRules */
final readonly class EnquiryEditor
{
    public const string CREATED = 'enquiry.created';
    public const string UPDATED = 'enquiry.updated';
    public const string ASSIGNED = 'enquiry.assigned';
    public const string CLOSED_AS_LOST = 'enquiry.closed_as_lost';
    public const string REOPENED = 'enquiry.reopened';
    public const string DELETED = 'enquiry.deleted';

    /** The audit trail outlives sc-31235's erasure, so an edit to one of these is recorded without its values, and a date as its month. */
    private const array ERASED = ['clientName', 'phone', 'email', 'where', 'bestWay'];

    public function __construct(
        private EnquiryRules $enquiryRules,
        private MembershipRepository $membershipRepository,
        private EnquiryNoteRepository $enquiryNoteRepository,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private ClockInterface $clock,
        private ConsultationEditor $consultationEditor,
        private DeletionRecorder $deletionRecorder,
    ) {
    }

    /** @param TypedEnquiry $typed */
    public function create(Organisation $organisation, EnquiryViewer $viewer, array $typed, ?string $mind, ?string $assignedTo): Enquiry
    {
        $fields = $this->enquiryRules->check($typed, true, $this->todayFor($viewer));
        $note = $this->enquiryRules->note($mind, 'note');
        $assignee = $viewer->manages && null !== $assignedTo ? $this->assignee($organisation, $assignedTo) : $viewer->membership;
        $now = $this->clock->now();

        $enquiry = new Enquiry($organisation, $fields->clientName, $viewer->user, $now);
        self::applyFields($enquiry, $fields);
        $enquiry->setAssignedTo($assignee);
        $this->entityManager->persist($enquiry);

        if (null !== $note) {
            $this->entityManager->persist(new EnquiryNote($enquiry, $viewer->user, $note, $now));
        }

        $this->recordChange(self::CREATED, $enquiry, $viewer);
        $this->entityManager->flush();

        return $enquiry;
    }

    /** @param array<string, mixed> $sent */
    public function edit(Enquiry $enquiry, EnquiryViewer $viewer, array $sent): void
    {
        $this->mayEdit($enquiry, $viewer);
        $held = self::typedFrom($enquiry);
        /** @var TypedEnquiry $typed */
        $typed = [...$held, ...Dict\intersect_by_key($sent, $held)];
        $dateChanged = Iter\contains_key($sent, 'date') && $sent['date'] !== $held['date'];
        $fields = $this->enquiryRules->check($typed, $dateChanged, $this->todayFor($viewer));

        $before = self::audited($enquiry);
        $enquiry->setClientName($fields->clientName);
        self::applyFields($enquiry, $fields);
        $changes = Auditor::diff($before, self::audited($enquiry));

        foreach (self::ERASED as $field) {
            if (Iter\contains_key($changes, $field)) {
                $changes[$field] = [null, null];
            }
        }

        if (Iter\contains_key($changes, 'date')) {
            $changes['date'] = [self::month($changes['date'][0]), self::month($changes['date'][1])];
        }

        if ([] !== $changes) {
            $enquiry->setChangedAt($this->clock->now());
            $this->recordChange(self::UPDATED, $enquiry, $viewer, $changes);
        }

        $this->entityManager->flush();
    }

    public function assign(Enquiry $enquiry, EnquiryViewer $viewer, ?string $assignedTo): void
    {
        if (!$viewer->manages) {
            throw ApiException::forbidden('enquiries.assign_refused');
        }

        $this->mayEdit($enquiry, $viewer);
        $was = $enquiry->getAssignedTo();
        $now = null === $assignedTo ? null : $this->assignee($enquiry->getOrganisation(), $assignedTo);

        if ($was?->getId()->toRfc4122() === $now?->getId()->toRfc4122()) {
            return;
        }

        $enquiry->setAssignedTo($now);
        $enquiry->setChangedAt($this->clock->now());
        $this->recordChange(self::ASSIGNED, $enquiry, $viewer, ['assignedTo' => [$was?->getId()->toRfc4122(), $now?->getId()->toRfc4122()]]);
        $this->entityManager->flush();
    }

    /** Flushing is the caller's. */
    public function unassign(Enquiry $enquiry, Membership $from, Actor $actor, ?Uuid $actorId, ?string $actorLabel): void
    {
        $enquiry->setAssignedTo(null);
        $this->auditor->record(self::ASSIGNED, 'Enquiry', $enquiry->getId(), $actor, $actorId, $actorLabel, ['assignedTo' => [$from->getId()->toRfc4122(), null]]);
    }

    public function addNote(Enquiry $enquiry, EnquiryViewer $viewer, ?string $typed): EnquiryNote
    {
        $this->mayEdit($enquiry, $viewer);
        $text = $this->enquiryRules->note($typed, 'text') ?? throw ApiException::validation([$this->enquiryRules->violation('text', 'validation.enquiry_note_required')]);
        $now = $this->clock->now();
        $note = new EnquiryNote($enquiry, $viewer->user, $text, $now);
        $this->entityManager->persist($note);
        $enquiry->setChangedAt($now);
        $this->entityManager->flush();

        return $note;
    }

    public function editNote(Enquiry $enquiry, EnquiryViewer $viewer, string $noteId, ?string $typed): void
    {
        $this->mayEdit($enquiry, $viewer);
        $note = $this->enquiryNoteRepository->findOneOn($enquiry, $noteId) ?? throw ApiException::notFound('enquiries.note_not_found');

        if (!($note->getAuthor()?->getId()->equals($viewer->user->getId()) ?? false)) {
            throw ApiException::forbidden('enquiries.note_not_yours');
        }

        $text = $this->enquiryRules->note($typed, 'text') ?? throw ApiException::validation([$this->enquiryRules->violation('text', 'validation.enquiry_note_required')]);

        if ($text === $note->getText()) {
            return;
        }

        $now = $this->clock->now();
        $note->setText($text, $now);
        $enquiry->setChangedAt($now);
        $this->entityManager->flush();
    }

    public function closeAsLost(Enquiry $enquiry, EnquiryViewer $viewer, EnquiryLostReason $reason, ?string $typedLine): void
    {
        $this->mayEdit($enquiry, $viewer);
        $line = $this->enquiryRules->lostLine($typedLine);
        self::notWon($enquiry);

        if (EnquiryStatus::Open !== $enquiry->getStatus()) {
            throw ApiException::conflict('enquiries.not_open');
        }

        $now = $this->clock->now();
        $enquiry->setStatus(EnquiryStatus::Lost);
        $enquiry->setLost($reason, $line);
        $enquiry->setClosedAt($now);
        $enquiry->setEventDeletedAt(null);
        $this->consultationEditor->cancelAhead($enquiry, $viewer);
        $enquiry->setChangedAt($now);
        $this->recordChange(self::CLOSED_AS_LOST, $enquiry, $viewer, [
            'status' => [EnquiryStatus::Open->value, EnquiryStatus::Lost->value],
            'lostReason' => [null, $reason->value],
        ]);
        $this->entityManager->flush();
    }

    public function reopen(Enquiry $enquiry, EnquiryViewer $viewer): void
    {
        $this->mayEdit($enquiry, $viewer);
        self::notWon($enquiry);

        if (EnquiryStatus::Lost !== $enquiry->getStatus()) {
            throw ApiException::conflict('enquiries.not_lost');
        }

        $reason = $enquiry->getLostReason();
        $enquiry->setStatus(EnquiryStatus::Open);
        $enquiry->setLost(null, null);
        $enquiry->setClosedAt(null);
        $enquiry->setChangedAt($this->clock->now());
        $this->recordChange(self::REOPENED, $enquiry, $viewer, [
            'status' => [EnquiryStatus::Lost->value, EnquiryStatus::Open->value],
            'lostReason' => [$reason?->value, null],
        ]);
        $this->entityManager->flush();
    }

    /** For good, with its notes (sc-31235): an Owner's or an Admin's, whenever a client asks, on any enquiry that has not become an event. */
    public function delete(Enquiry $enquiry, EnquiryViewer $viewer): void
    {
        if (!$viewer->manages) {
            throw ApiException::forbidden('enquiries.delete_refused');
        }

        if (EnquiryStatus::Won === $enquiry->getStatus()) {
            throw new ApiException(ErrorCode::EnquiryHasEvent, 'enquiries.has_event');
        }

        $now = $this->clock->now();
        $this->entityManager->wrapInTransaction(function () use ($enquiry, $viewer, $now): void {
            $this->recordChange(self::DELETED, $enquiry, $viewer, occurredAt: $now);
            $this->deletionRecorder->deleted(RecordedDeletionKind::Enquiry, [$enquiry->getId()], $now, $viewer->user->getId());
            $this->consultationEditor->deleteWith($enquiry);
            $this->entityManager->remove($enquiry);
            $this->entityManager->flush();
        });
    }

    /** Reopen and Close as lost from a page that has not seen it become an event (sc-31232). */
    private static function notWon(Enquiry $enquiry): void
    {
        if (EnquiryStatus::Won === $enquiry->getStatus()) {
            throw new ApiException(ErrorCode::EnquiryHasEvent, 'enquiries.became_event');
        }
    }

    private function mayEdit(Enquiry $enquiry, EnquiryViewer $viewer): void
    {
        if (!$viewer->sees($enquiry)) {
            throw ApiException::notFound('enquiries.not_found');
        }

        if (null !== $enquiry->getErasedAt()) {
            throw ApiException::conflict('enquiries.erased');
        }
    }

    private function assignee(Organisation $organisation, string $membershipId): Membership
    {
        $membership = Uuid::isValid($membershipId) ? $this->membershipRepository->findOneBy(['id' => $membershipId, 'organisation' => $organisation]) : null;

        if (null === $membership || MembershipStatus::Active !== $membership->getStatus()) {
            throw ApiException::validation([$this->enquiryRules->violation('assignedTo', 'validation.enquiry_assignee_invalid')]);
        }

        return $membership;
    }

    private function todayFor(EnquiryViewer $viewer): DateTimeImmutable
    {
        return $this->clock->now()->setTimezone($viewer->zone());
    }

    private static function applyFields(Enquiry $enquiry, EnquiryFields $fields): void
    {
        $enquiry->setPhone($fields->phone?->number, $fields->phone?->countryCode);
        $enquiry->setEmail($fields->email);
        $enquiry->setBestWay($fields->bestWay);
        $enquiry->setEventType($fields->eventType);
        $enquiry->setDate($fields->date);
        $enquiry->setGuests($fields->guests);
        $enquiry->setWhere($fields->where);
        $enquiry->setBudget($fields->budgetMinor, $fields->budgetCurrency);
        $enquiry->setFoundVia($fields->foundVia);
    }

    /** @return TypedEnquiry */
    private static function typedFrom(Enquiry $enquiry): array
    {
        $minor = $enquiry->getBudgetMinor();
        $currency = $enquiry->getBudgetCurrency();

        return [
            'clientName' => Type\string()->assert($enquiry->getClientName()),
            'phoneNumber' => $enquiry->getPhone(),
            'phoneCountryCode' => $enquiry->getPhoneCountryCode(),
            'email' => $enquiry->getEmail(),
            'bestWay' => $enquiry->getBestWay(),
            'eventType' => $enquiry->getEventType(),
            'date' => $enquiry->getDate()?->format('Y-m-d'),
            'guests' => $enquiry->getGuests(),
            'where' => $enquiry->getWhere(),
            'budgetAmount' => null === $minor || null === $currency ? null : Money::written($minor, $currency),
            'budgetCurrency' => $currency,
            'foundVia' => $enquiry->getFoundVia(),
        ];
    }

    /** @return array<string, mixed> */
    private static function audited(Enquiry $enquiry): array
    {
        $minor = $enquiry->getBudgetMinor();
        $currency = $enquiry->getBudgetCurrency();

        return [
            'clientName' => $enquiry->getClientName(),
            'phone' => $enquiry->getPhone(),
            'email' => $enquiry->getEmail(),
            'where' => $enquiry->getWhere(),
            'bestWay' => $enquiry->getBestWay()?->value,
            'eventType' => $enquiry->getEventType()?->value,
            'date' => $enquiry->getDate()?->format('Y-m-d'),
            'guests' => $enquiry->getGuests(),
            'budget' => null === $minor || null === $currency ? null : Money::written($minor, $currency) . ' ' . $currency,
            'foundVia' => $enquiry->getFoundVia()?->value,
        ];
    }

    private static function month(mixed $day): ?string
    {
        return null === $day ? null : Str\slice(Type\string()->coerce($day), 0, 7);
    }

    /** @param array<string, array{0: mixed, 1: mixed}> $changes */
    private function recordChange(string $action, Enquiry $enquiry, EnquiryViewer $viewer, array $changes = [], ?DateTimeImmutable $occurredAt = null): void
    {
        $this->auditor->record($action, 'Enquiry', $enquiry->getId(), Actor::User, $viewer->user->getId(), $viewer->user->getName(), $changes, $occurredAt);
    }
}
