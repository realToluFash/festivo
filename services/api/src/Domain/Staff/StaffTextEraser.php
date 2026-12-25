<?php

declare(strict_types=1);

namespace App\Domain\Staff;

use App\Domain\Staff\Link\Text\StaffLinkTextNotice;
use App\Domain\Staff\ShiftNotice\ClockOutReminderNotice;
use App\Domain\Staff\ShiftNotice\ShiftChangeNotice;
use App\Domain\Staff\ShiftNotice\ShiftConcludedNotice;
use App\Domain\Staff\ShiftNotice\ShiftNotices;
use App\Domain\Staff\ShiftNotice\ShiftReminderNotice;
use App\Domain\Staff\ShiftNotice\StaffRemovedNotice;
use App\Entity\StaffMember;
use App\Enum\EventStatus;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\ScheduledNotificationStatus;
use DateInterval;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Doctrine\DBAL\Types\Types;
use Psl\Type;
use Psr\Clock\ClockInterface;

/** UK GDPR Art. 5(1)(c) and (e) on the numbers in the stored copies of texts to an event's staff (sc-207430). An attempt still waiting finds no number and is cancelled by the worker. */
final readonly class StaffTextEraser
{
    public const int BATCH_SIZE = 1000;

    private const array TYPES = [
        StaffLinkTextNotice::NAME,
        ShiftChangeNotice::NAME,
        ShiftConcludedNotice::NAME,
        ShiftReminderNotice::NAME,
        ClockOutReminderNotice::NAME,
    ];

    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /** As they leave the roster. The text telling them so is not covered: the worker clears it when it ends, and `eraseDue` at its limit. */
    public function forget(StaffMember $entry): void
    {
        $theirs = ['event' => $entry->getEvent()->getId()->toRfc4122(), 'entry' => $entry->getId()->toRfc4122()];

        $this->connection->executeStatement(
            'UPDATE notification_deliveries SET address = NULL WHERE event_id = :event AND recipient_id = :entry AND type IN (:types) AND address IS NOT NULL',
            [...$theirs, 'types' => self::TYPES],
            ['types' => ArrayParameterType::STRING],
        );
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE scheduled_notifications
                SET audience = jsonb_set(audience, '{conditions,address}', '""')
                WHERE event_id = :event AND type = :link AND audience -> 'only' ->> 0 = :entry AND audience -> 'conditions' ->> 'address' <> ''
                SQL,
            [...$theirs, 'link' => StaffLinkTextNotice::NAME],
        );
    }

    /** @return int how many stored copies lost a number or a name */
    public function eraseDue(int $batchSize = self::BATCH_SIZE): int
    {
        return $this->inBatches($batchSize, <<<'SQL'
            WITH batch AS MATERIALIZED (
                SELECT d.id
                FROM notification_deliveries d
                JOIN events e ON e.id = d.event_id
                LEFT JOIN staff_members m ON m.id = d.recipient_id
                WHERE d.type IN (:types) AND d.channel = :sms AND d.address IS NOT NULL
                  AND (m.id IS NULL OR m.contacts_erased_at IS NOT NULL OR (e.status <> :draft AND e.closes_at <= :cutoff))
                LIMIT :batch
                FOR UPDATE OF d SKIP LOCKED
            )
            UPDATE notification_deliveries SET address = NULL FROM batch WHERE notification_deliveries.id = batch.id
            SQL)
        + $this->inBatches($batchSize, <<<'SQL'
            WITH batch AS MATERIALIZED (
                SELECT s.id
                FROM scheduled_notifications s
                JOIN events e ON e.id = s.event_id
                LEFT JOIN staff_members m ON m.id = CAST(s.audience -> 'only' ->> 0 AS uuid)
                WHERE s.type = :link AND s.audience -> 'conditions' ->> 'address' <> ''
                  AND (m.id IS NULL OR m.contacts_erased_at IS NOT NULL OR (e.status <> :draft AND e.closes_at <= :cutoff))
                LIMIT :batch
                FOR UPDATE OF s SKIP LOCKED
            )
            UPDATE scheduled_notifications SET audience = jsonb_set(audience, '{conditions,address}', '""') FROM batch WHERE scheduled_notifications.id = batch.id
            SQL)
        + $this->inBatches($batchSize, <<<'SQL'
            WITH batch AS MATERIALIZED (
                SELECT d.id
                FROM notification_deliveries d
                JOIN scheduled_notifications s ON s.id = d.scheduled_notification_id
                WHERE d.type = :removed AND d.address IS NOT NULL AND (d.status <> :pending OR s.created_at <= :removalCutoff)
                LIMIT :batch
                FOR UPDATE OF d SKIP LOCKED
            )
            UPDATE notification_deliveries SET address = NULL FROM batch WHERE notification_deliveries.id = batch.id
            SQL)
        + $this->inBatches($batchSize, <<<'SQL'
            WITH batch AS MATERIALIZED (
                SELECT s.id
                FROM scheduled_notifications s
                WHERE s.type = :removed
                  AND (s.audience -> 'conditions' ->> 'mobile' IS NOT NULL OR s.audience -> 'conditions' ->> 'name' <> '')
                  AND (
                      s.created_at <= :removalCutoff
                      OR (s.status <> :scheduled AND NOT EXISTS (SELECT 1 FROM notification_deliveries d WHERE d.scheduled_notification_id = s.id AND d.status = :pending))
                  )
                LIMIT :batch
                FOR UPDATE OF s SKIP LOCKED
            )
            UPDATE scheduled_notifications
            SET audience = jsonb_set(audience, '{conditions}', (audience -> 'conditions') || '{"mobile": null, "name": ""}'::jsonb)
            FROM batch
            WHERE scheduled_notifications.id = batch.id
            SQL);
    }

    private function inBatches(int $batchSize, string $sql): int
    {
        $now = $this->clock->now();
        $erased = 0;

        do {
            $batch = Type\int()->coerce($this->connection->executeStatement(
                $sql,
                [
                    'types' => self::TYPES,
                    'link' => StaffLinkTextNotice::NAME,
                    'removed' => StaffRemovedNotice::NAME,
                    'sms' => NotificationChannel::Sms->value,
                    'pending' => NotificationDeliveryStatus::Pending->value,
                    'scheduled' => ScheduledNotificationStatus::Pending->value,
                    'draft' => EventStatus::Draft->value,
                    'cutoff' => $now->modify(StaffContactsEraser::AFTER),
                    'removalCutoff' => $now->sub(new DateInterval(ShiftNotices::REMOVAL_KEPT_FOR)),
                    'batch' => $batchSize,
                ],
                [
                    'types' => ArrayParameterType::STRING,
                    'cutoff' => Types::DATETIME_IMMUTABLE,
                    'removalCutoff' => Types::DATETIME_IMMUTABLE,
                    'batch' => ParameterType::INTEGER,
                ],
            ));
            $erased += $batch;
        } while ($batch === $batchSize);

        return $erased;
    }
}
