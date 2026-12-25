<?php

declare(strict_types=1);

namespace App\Domain\Messaging\AccountMail;

use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\NotificationRegistry;
use App\Enum\NotificationCategory;
use DateInterval;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Doctrine\DBAL\Types\Types;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** UK GDPR Art. 5(1)(e) on the stored copy of every account and security email, its words and its address (sc-207053, sc-207391). The delivery goes by the foreign key's cascade. */
final readonly class AccountMailEraser
{
    /** The limit is 30 days and the job runs once a day: two days short of it, so one failed night still leaves a run in time. */
    public const string KEPT_FOR = 'P28D';

    public const int BATCH_SIZE = 1000;

    public function __construct(
        private Connection $connection,
        private NotificationRegistry $notificationRegistry,
        private ClockInterface $clock,
    ) {
    }

    /** From the send's own outcome, never from a provider's later report on it. One still waiting or being retried is kept. */
    public function eraseDue(int $batchSize = self::BATCH_SIZE): int
    {
        $cutoff = $this->clock->now()->sub(new DateInterval(self::KEPT_FOR));
        $types = Vec\filter($this->notificationRegistry->types(), static fn (NotificationTypeInterface $type): bool => NotificationCategory::AccountSecurity === $type->category());
        $erased = 0;

        do {
            $batch = Type\int()->coerce($this->connection->executeStatement(
                // As an IN (…) subquery the planner may run it once per row, past the limit, and the loop then stops early.
                <<<'SQL'
                    WITH batch AS MATERIALIZED (
                        SELECT s.id
                        FROM scheduled_notifications s
                        WHERE s.type IN (:types)
                          AND s.finished_at <= :cutoff
                          AND NOT EXISTS (
                              SELECT 1 FROM notification_deliveries d
                              WHERE d.scheduled_notification_id = s.id
                                AND (d.finished_at IS NULL OR d.finished_at > :cutoff)
                          )
                        LIMIT :batch
                        FOR UPDATE OF s SKIP LOCKED
                    )
                    DELETE FROM scheduled_notifications
                    USING batch
                    WHERE scheduled_notifications.id = batch.id
                    SQL,
                [
                    'types' => Vec\map($types, static fn (NotificationTypeInterface $type): string => $type->name()),
                    'cutoff' => $cutoff,
                    'batch' => $batchSize,
                ],
                ['types' => ArrayParameterType::STRING, 'cutoff' => Types::DATETIME_IMMUTABLE, 'batch' => ParameterType::INTEGER],
            ));
            $erased += $batch;
        } while ($batch === $batchSize);

        return $erased;
    }
}
