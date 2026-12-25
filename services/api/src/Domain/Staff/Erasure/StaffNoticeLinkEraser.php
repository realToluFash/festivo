<?php

declare(strict_types=1);

namespace App\Domain\Staff\Erasure;

use App\Domain\Staff\Absence\ShiftAbsenceNotice;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\ScheduledNotificationStatus;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** Erases who an event's stored staffing notices were about or went to (sc-210718), found by the event and never by its roster, which the worker may have left. What each said of the shift, and how it ended, stays. */
final readonly class StaffNoticeLinkEraser
{
    /** SQL true of an event `e` whose stored staffing notices still link to a worker's account. */
    public const string LEFT_TO_ERASE = <<<'SQL'
        (
            EXISTS (
                SELECT 1 FROM scheduled_notifications n
                WHERE  n.event_id = e.id
                  AND  ((n.type = 'staff.shift_absence' AND (n.payload ->> 'accountId' IS NOT NULL OR n.audience -> 'except' <> '[]'::jsonb))
                        OR (n.audience ->> 'kind' = 'staff' AND n.audience -> 'conditions' ->> 'account' IS NOT NULL))
            )
            OR EXISTS (SELECT 1 FROM notification_deliveries d WHERE d.event_id = e.id AND d.recipient_kind = 'staff' AND d.channel = 'push' AND d.recipient_id <> d.id)
        )
        SQL;

    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /**
     * Inside the caller's transaction, with each event locked by it. Anything still to go is cancelled.
     *
     * @param list<string> $eventIds
     */
    public function wipe(array $eventIds): void
    {
        $parameters = [
            'events' => $eventIds,
            'now' => $this->clock->now(),
            'absence' => ShiftAbsenceNotice::NAME,
            'staff' => NotificationAudienceKind::Staff->value,
        ];
        $types = ['events' => ArrayParameterType::STRING, 'now' => Types::DATETIME_IMMUTABLE];

        // The scheduled rows first, as the worker locks them, so a fan-out under way ends before its deliveries are read.
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE scheduled_notifications
                SET    payload = CASE WHEN type = :absence THEN payload - 'name' - 'accountId' ELSE payload END,
                       audience = CASE
                           WHEN type = :absence THEN jsonb_set(audience, '{except}', '[]')
                           WHEN audience -> 'conditions' ->> 'account' IS NOT NULL THEN jsonb_set(audience, '{conditions,account}', 'null')
                           ELSE audience
                       END,
                       status = CASE WHEN finished_at IS NULL THEN :cancelled ELSE status END, finished_at = COALESCE(finished_at, :now)
                WHERE  event_id IN (:events) AND (type = :absence OR audience ->> 'kind' = :staff)
                SQL,
            [...$parameters, 'cancelled' => ScheduledNotificationStatus::Cancelled->value],
            $types,
        );
        // A push went to the worker's account. Its own id stands in: the column takes no null, and each stays unique.
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries
                SET    recipient_id = CASE WHEN recipient_kind = :staff AND channel = :push THEN id ELSE recipient_id END,
                       address = CASE WHEN recipient_kind = :staff THEN NULL ELSE address END,
                       last_error = CASE WHEN recipient_kind = :staff THEN NULL ELSE last_error END,
                       status = CASE WHEN finished_at IS NULL THEN :cancelled ELSE status END, finished_at = COALESCE(finished_at, :now)
                WHERE  event_id IN (:events) AND (type = :absence OR recipient_kind = :staff)
                SQL,
            [...$parameters, 'push' => NotificationChannel::Push->value, 'cancelled' => NotificationDeliveryStatus::Cancelled->value],
            $types,
        );
    }

    /** @return int how many events, their staffing already erased, still held a link: each commits by itself, so a run cut short is taken up by the next */
    public function eraseLeft(): int
    {
        $left = self::LEFT_TO_ERASE;
        $eventIds = Vec\map(
            $this->connection->fetchFirstColumn("SELECT e.id FROM events e WHERE e.staffing_erased_at IS NOT NULL AND {$left} ORDER BY e.id"),
            static fn (mixed $id): string => Type\string()->coerce($id),
        );

        foreach ($eventIds as $eventId) {
            $this->connection->transactional(function () use ($eventId): void {
                $this->connection->executeStatement('SELECT 1 FROM events WHERE id = :id FOR UPDATE', ['id' => $eventId]);
                $this->wipe([$eventId]);
            });
        }

        return Iter\count($eventIds);
    }
}
