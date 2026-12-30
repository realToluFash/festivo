<?php

declare(strict_types=1);

namespace App\Domain\Staff\Absence;

use App\Audit\Auditor;
use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Staff\ShiftClock;
use App\Domain\Staff\ShiftNotice\ShiftReminders;
use App\Domain\Staff\StaffRosterPublisher;
use App\Entity\ShiftAbsence;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\EventPhase;
use App\Enum\Permission;
use App\Http\Exception\ApiException;
use App\Repository\ShiftAbsenceRepository;
use App\Repository\StaffShiftRepository;
use DateTimeZone;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Can't make it, from the person's own link (sc-112434): a mark on their place on one shift that removes nobody, and tells those who manage the staff at once. */
final readonly class ShiftAbsences
{
    public const string MARKED = 'staff.cant_make_it';

    public const string UNMARKED = 'staff.can_make_it';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ShiftAbsenceRepository $shiftAbsenceRepository,
        private StaffShiftRepository $staffShiftRepository,
        private NotificationScheduler $notificationScheduler,
        private ShiftReminders $shiftReminders,
        private StaffRosterPublisher $staffRosterPublisher,
        private Auditor $auditor,
        private TranslatorInterface $translator,
        private ClockInterface $clock,
    ) {
    }

    /** Only one of their own shifts, else 404 as for a link that does not exist; refused 409 once it has started and 409 `event_concluded` once the event is Finished, recording nothing. Pressing what is already so changes nothing and tells nobody. */
    public function mark(StaffMember $entry, string $shiftId, bool $cant, User $by): void
    {
        $event = $entry->getEvent();

        $this->entityManager->wrapInTransaction(function () use ($event, $entry, $shiftId, $cant, $by): void {
            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $shift = $this->shiftOf($entry, $shiftId);
            $now = $this->clock->now();

            if (EventPhase::Finished === EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now)) {
                throw new ApiException(ErrorCode::EventConcluded, $this->translator->trans('staff.cant_make_it_over'));
            }

            if (ShiftClock::instant($shift->getStartsAt(), $event) <= $now) {
                throw new ApiException(ErrorCode::StaffShiftStarted, $this->translator->trans('staff.cant_make_it_started'));
            }

            $mark = $this->shiftAbsenceRepository->findOneOn($shift, $entry);

            if ($cant === (null !== $mark)) {
                return;
            }

            if (null === $mark) {
                $this->entityManager->persist(new ShiftAbsence($shift, $entry, $now));
            } else {
                $this->entityManager->remove($mark);
            }

            $this->auditor->record($cant ? self::MARKED : self::UNMARKED, 'StaffShift', $shift->getId(), Actor::User, $by->getId(), $by->getName(), ['person' => [null, $entry->getId()->toRfc4122()]]);
            $this->entityManager->flush();
            $this->shiftReminders->plan($entry);
            $this->tell($entry, $shift, $cant, $by);
        });

        $this->staffRosterPublisher->publish($event);
    }

    /** @return array{cantMakeIt: bool, changeable: bool} whether it is marked, and whether either button is offered: before the shift's start, and never once the event is Finished */
    public function stateOf(StaffShift $shift, StaffMember $entry): array
    {
        $event = $entry->getEvent();
        $now = $this->clock->now();

        return [
            'cantMakeIt' => null !== $this->shiftAbsenceRepository->findOneOn($shift, $entry),
            'changeable' => EventPhase::Finished !== EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now)
                && ShiftClock::instant($shift->getStartsAt(), $event) > $now,
        ];
    }

    /** @return list<array<string, mixed>> the person's shifts still to start, soonest first, each with its job and times in the event's offset */
    public function ahead(StaffMember $entry): array
    {
        $event = $entry->getEvent();
        $zone = new DateTimeZone($event->getTimeZone());
        $now = $this->clock->now();
        $shifts = Vec\filter($this->staffShiftRepository->findOfPerson($entry), static fn (StaffShift $shift): bool => ShiftClock::instant($shift->getStartsAt(), $event) > $now);

        return Vec\map($shifts, fn (StaffShift $shift): array => [
            'id' => $shift->getId()->toRfc4122(),
            'job' => $shift->getJob()->getName(),
            'startsAt' => ShiftClock::instant($shift->getStartsAt(), $event)->setTimezone($zone)->format(\DATE_ATOM),
            'endsAt' => ShiftClock::instant($shift->getEndsAt(), $event)->setTimezone($zone)->format(\DATE_ATOM),
            ...$this->stateOf($shift, $entry),
        ]);
    }

    /** Their place went, or they clocked in: the mark goes with no push. Call it inside the change's own transaction. */
    public function clear(StaffShift $shift, StaffMember $entry): bool
    {
        $mark = $this->shiftAbsenceRepository->findOneOn($shift, $entry);

        if (null === $mark) {
            return false;
        }

        $this->entityManager->remove($mark);

        return true;
    }

    public function clearAll(StaffMember $entry): void
    {
        foreach ($this->shiftAbsenceRepository->findOfPerson($entry) as $mark) {
            $this->entityManager->remove($mark);
        }
    }

    private function shiftOf(StaffMember $entry, string $shiftId): StaffShift
    {
        $id = Uuid::isValid($shiftId) ? Uuid::fromString($shiftId) : null;

        return Iter\search($this->staffShiftRepository->findOfPerson($entry), static fn (StaffShift $shift): bool => null !== $id && $shift->getId()->equals($id))
            ?? throw ApiException::notFound('access.not_found');
    }

    private function tell(StaffMember $entry, StaffShift $shift, bool $cant, User $by): void
    {
        $event = $entry->getEvent();
        $id = Uuid::v7()->toRfc4122();

        $this->notificationScheduler->schedule(
            ShiftAbsenceNotice::NAME,
            ShiftAbsenceNotice::NAME . ':' . $id,
            'shift-absence:' . $id,
            Trigger::at($this->clock->now()),
            Audience::membersOfEvent($event->getOrganisation()->getId(), $event->getId(), Permission::StaffManage, [$by->getId()]),
            ShiftAbsenceNotice::payload($event, $by, $entry->getFullName(), $shift->getJob()->getName(), $shift->getStartsAt(), $shift->getEndsAt(), $cant),
            $event,
        );
    }
}
