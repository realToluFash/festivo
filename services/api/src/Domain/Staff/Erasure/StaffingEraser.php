<?php

declare(strict_types=1);

namespace App\Domain\Staff\Erasure;

use App\AI\InteractionEraser;
use App\Domain\RunOfShow\Card\RunOfShowCardEraser;
use App\Domain\Staff\Absence\ShiftAbsenceNotice;
use App\Domain\Staff\Http\StaffHoursSerialiser;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Enum\CostBasis;
use App\Enum\LinkPurpose;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\ScheduledNotificationStatus;
use App\Locale\NameNormaliser;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\LockMode;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Erases who worked an event (sc-206777): its roster, their hours, their pay, who came in by a door code, who its schedule names, and who pressed it with the links its stored cards keep to them (sc-210734). The jobs, shifts, stations, schedule and audit log stay. */
final readonly class StaffingEraser
{
    /** SQL true of an event `e` with any of it still held. */
    public const string LEFT_TO_ERASE = <<<'SQL'
        (e.staffing_erased_at IS NULL AND (
            EXISTS (SELECT 1 FROM staff_members m WHERE m.event_id = e.id)
            OR EXISTS (SELECT 1 FROM staff_rates r WHERE r.event_id = e.id)
            OR EXISTS (SELECT 1 FROM shift_attendances a JOIN staff_shifts s ON s.id = a.shift_id JOIN staff_jobs j ON j.id = s.job_id WHERE j.event_id = e.id)
            OR EXISTS (SELECT 1 FROM door_code_redemptions d JOIN door_codes c ON c.id = d.door_code_id WHERE c.event_id = e.id)
            OR EXISTS (SELECT 1 FROM event_people p WHERE p.event_id = e.id AND p.door_code_id IS NOT NULL)
            OR EXISTS (SELECT 1 FROM schedule_items i WHERE i.event_id = e.id AND i.owner_name IS NOT NULL)
            OR EXISTS (SELECT 1 FROM schedule_presses q WHERE q.event_id = e.id AND (q.pressed_by_id IS NOT NULL OR q.pressed_by_name IS NOT NULL))
            OR
        SQL . ' ' . RunOfShowCardEraser::LEFT_TO_ERASE . '))';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private StaffHoursSerialiser $staffHoursSerialiser,
        private StaffingRecords $staffingRecords,
        private InteractionEraser $interactionEraser,
        private ServiceAttributionEraser $serviceAttributionEraser,
        private RunOfShowCardEraser $runOfShowCardEraser,
        private ClockInterface $clock,
    ) {
    }

    /**
     * Inside the caller's transaction, whose commit follows the record of it: a run that cannot write the record erases nothing.
     *
     * @param list<string> $staffing the events to erase who worked of
     * @param list<string> $service  the events to erase who did what during service of (sc-207713)
     */
    public function erase(Organisation $organisation, array $staffing, array $service, DateTimeImmutable $at): void
    {
        $kept = [];
        $events = [];

        $attributed = [];

        foreach (Vec\sort(Vec\unique([...$staffing, ...$service])) as $id) {
            $event = $this->entityManager->find(Event::class, Uuid::fromString($id));

            if (null === $event) {
                continue;
            }

            $this->entityManager->refresh($event, LockMode::PESSIMISTIC_WRITE);
            $events[] = $event;

            if (Iter\contains($staffing, $id)) {
                $kept[$id] = $this->keepable($event);
            }

            if (Iter\contains($service, $id)) {
                $attributed[] = $id;
            }
        }

        $this->wipe($kept, $at);
        $this->serviceAttributionEraser->wipe($attributed, $at);
        $this->staffingRecords->keep($organisation->getId(), $at, $kept, $attributed);

        foreach ($events as $event) {
            $this->entityManager->refresh($event);
        }
    }

    /** A restore's step only: every event the record names is erased again, one in its restore window included. */
    public function replayKept(): int
    {
        $records = $this->staffingRecords->kept();

        foreach ($records as $record) {
            $this->entityManager->wrapInTransaction(function () use ($record): void {
                $this->wipe($record['events'], $record['erasedAt']);
                $this->serviceAttributionEraser->wipe($record['service'], $record['erasedAt']);
            });
        }

        return Iter\count($records);
    }

    /** The event's hours as Hours worked last gave them, or null when one person worked them all, whose hours the total would be. */
    private function keepable(Event $event): ?int
    {
        $page = $this->staffHoursSerialiser->page($event, false);
        $worked = Vec\filter($page['rows'], static fn (array $row): bool => $row['workedMinutes'] > 0);
        $people = Vec\unique(Vec\map($worked, static fn (array $row): string => NameNormaliser::key($row['name'])));

        return 1 === Iter\count($people) ? null : $page['summary']['workedMinutes'];
    }

    /** @param array<string, ?int> $kept each event's minutes to keep */
    private function wipe(array $kept, DateTimeImmutable $at): void
    {
        if ([] === $kept) {
            return;
        }

        $events = ['events' => Vec\keys($kept)];
        $now = ['now' => $this->clock->now()];
        $run = fn (string $sql, array $parameters = []): int|string => $this->connection->executeStatement(
            $sql,
            [...$events, ...$parameters],
            ['events' => ArrayParameterType::STRING, 'now' => Types::DATETIME_IMMUTABLE],
        );

        $run('DELETE FROM shift_attendances a USING staff_shifts s, staff_jobs j WHERE s.id = a.shift_id AND j.id = s.job_id AND j.event_id IN (:events)');
        $run('DELETE FROM staff_rates WHERE event_id IN (:events)');
        $run(
            <<<'SQL'
                UPDATE notification_deliveries
                SET    address = NULL, last_error = NULL,
                       status = CASE WHEN finished_at IS NULL THEN :cancelled ELSE status END, finished_at = COALESCE(finished_at, :now)
                WHERE  recipient_kind = :staff AND recipient_id IN (SELECT id FROM staff_members WHERE event_id IN (:events))
                SQL,
            [...$now, 'cancelled' => NotificationDeliveryStatus::Cancelled->value, 'staff' => NotificationAudienceKind::Staff->value],
        );
        $run('DELETE FROM staff_members WHERE event_id IN (:events)');
        $run('DELETE FROM phone_sign_ins WHERE door_code_id IN (SELECT id FROM door_codes WHERE event_id IN (:events))');
        $run('DELETE FROM door_code_redemptions WHERE door_code_id IN (SELECT id FROM door_codes WHERE event_id IN (:events))');
        $run('DELETE FROM event_people WHERE event_id IN (:events) AND door_code_id IS NOT NULL AND membership_id IS NULL');
        $run('UPDATE event_people SET door_code_id = NULL WHERE event_id IN (:events) AND door_code_id IS NOT NULL');

        $run('UPDATE schedule_items SET owner_name = NULL, changed_by_id = NULL WHERE event_id IN (:events)');
        $run('UPDATE schedule_presses SET pressed_by_id = NULL, pressed_by_name = NULL WHERE event_id IN (:events)');
        $this->runOfShowCardEraser->wipe(Vec\keys($kept));
        $run('DELETE FROM event_links WHERE event_id IN (:events) AND purpose = :cues', ['cues' => LinkPurpose::Cues->value]);

        $staffLines = ['staffTime' => CostBasis::PerStaffHour->value];
        $run('UPDATE payer_parts SET value = 0 WHERE line_id IN (SELECT id FROM budget_lines WHERE event_id IN (:events) AND basis = :staffTime)', $staffLines);
        $run('UPDATE budget_lines SET client_price_minor = NULL WHERE event_id IN (:events) AND basis = :staffTime', $staffLines);

        $this->forgetAbsenceNotices($run, $now);

        foreach ($kept as $id => $minutes) {
            $this->interactionEraser->eraseForEvent(Uuid::fromString($id));
            $this->connection->executeStatement(
                'UPDATE events SET staffing_erased_at = :at, kept_worked_minutes = :minutes WHERE id = :id',
                ['at' => $at, 'minutes' => $minutes, 'id' => $id],
                ['at' => Types::DATETIME_IMMUTABLE],
            );
        }
    }

    /**
     * @param callable(string, array<string, mixed>=): (int|string) $run
     * @param array{now: DateTimeImmutable}                         $now
     */
    private function forgetAbsenceNotices(callable $run, array $now): void
    {
        $type = ['absence' => ShiftAbsenceNotice::NAME];

        $run(
            <<<'SQL'
                UPDATE notification_deliveries SET status = :cancelled, finished_at = :now
                WHERE  finished_at IS NULL AND scheduled_notification_id IN (SELECT id FROM scheduled_notifications WHERE event_id IN (:events) AND type = :absence)
                SQL,
            [...$type, ...$now, 'cancelled' => NotificationDeliveryStatus::Cancelled->value],
        );
        $run(
            <<<'SQL'
                UPDATE scheduled_notifications
                SET    payload = payload - 'name',
                       status = CASE WHEN finished_at IS NULL THEN :cancelled ELSE status END, finished_at = COALESCE(finished_at, :now)
                WHERE  event_id IN (:events) AND type = :absence
                SQL,
            [...$type, ...$now, 'cancelled' => ScheduledNotificationStatus::Cancelled->value],
        );
    }
}
