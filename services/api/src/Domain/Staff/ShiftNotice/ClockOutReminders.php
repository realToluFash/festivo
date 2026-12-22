<?php

declare(strict_types=1);

namespace App\Domain\Staff\ShiftNotice;

use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Staff\Attendance\ClockWindow;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use App\Enum\ScheduledNotificationStatus;
use App\Repository\StaffShiftRepository;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** The end-of-shift reminder (sc-12923), planned for each of a person's shifts whenever their shifts or the reminder switch change: whether they clocked in is read when it goes. */
final readonly class ClockOutReminders
{
    private const string AFTER_THE_END = '+15 minutes';

    public function __construct(
        private NotificationScheduler $notificationScheduler,
        private StaffShiftRepository $staffShiftRepository,
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /** One whose time has passed goes at once, until its clock card is gone; one that has already gone is never planned again. */
    public function plan(StaffMember $entry): void
    {
        $now = $this->clock->now();
        $event = $entry->getEvent();
        $wanted = [];

        if ($event->remindsStaff()) {
            foreach ($this->staffShiftRepository->findOfPerson($entry) as $shift) {
                if (ClockWindow::lastOut($shift) > $now) {
                    $wanted[ClockOutReminderNotice::key($entry, $shift)] = $shift;
                }
            }
        }

        foreach ($this->waiting($entry) as $key) {
            if (!isset($wanted[$key])) {
                $this->notificationScheduler->cancel($key);
            }
        }

        $gone = $this->gone($entry);

        foreach ($wanted as $key => $shift) {
            if (Iter\contains($gone, $key)) {
                continue;
            }

            $at = self::dueAt($shift);
            $this->notificationScheduler->schedule(
                ClockOutReminderNotice::NAME,
                $key,
                $entry->getId()->toRfc4122() . ':' . $shift->getId()->toRfc4122(),
                $at > $now ? self::trigger($shift) : Trigger::at($now),
                Audience::staffMember($event->getId(), $entry->getId()),
                ['staffMemberId' => $entry->getId()->toRfc4122(), 'shiftId' => $shift->getId()->toRfc4122()],
                $event,
                ClockWindow::lastOut($shift),
            );
        }
    }

    public function forget(StaffMember $entry): void
    {
        foreach ($this->waiting($entry) as $key) {
            $this->notificationScheduler->cancel($key);
        }
    }

    public static function dueAt(StaffShift $shift): DateTimeImmutable
    {
        return ClockWindow::endOf($shift)->modify(self::AFTER_THE_END);
    }

    /** On the event's clock, so a new zone moves it with the shift. */
    private static function trigger(StaffShift $shift): Trigger
    {
        $wall = $shift->getEndsAt()->modify(self::AFTER_THE_END);

        return Trigger::relativeTo($wall->format('Y-m-d'), 'PT0S', $wall->format('H:i'));
    }

    /** @return list<string> the cancellation keys of the person's reminders still to go */
    private function waiting(StaffMember $entry): array
    {
        return $this->keys($entry, [ScheduledNotificationStatus::Pending]);
    }

    /** @return list<string> the cancellation keys of the person's reminders that went */
    private function gone(StaffMember $entry): array
    {
        return $this->keys($entry, [ScheduledNotificationStatus::FannedOut]);
    }

    /**
     * @param list<ScheduledNotificationStatus> $statuses
     *
     * @return list<string>
     */
    private function keys(StaffMember $entry, array $statuses): array
    {
        return Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            "SELECT DISTINCT cancellation_key FROM scheduled_notifications WHERE type = :type AND split_part(source_id, ':', 1) = :person AND status IN (:statuses)",
            [
                'type' => ClockOutReminderNotice::NAME,
                'person' => $entry->getId()->toRfc4122(),
                'statuses' => Vec\map($statuses, static fn (ScheduledNotificationStatus $status): string => $status->value),
            ],
            ['statuses' => ArrayParameterType::STRING],
        ));
    }
}
