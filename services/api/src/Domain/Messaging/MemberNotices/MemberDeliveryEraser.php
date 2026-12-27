<?php

declare(strict_types=1);

namespace App\Domain\Messaging\MemberNotices;

use App\Domain\Messaging\Interfaces\ForgetsSendsInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\NotificationRegistry;
use DateInterval;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Doctrine\DBAL\Types\Types;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** UK GDPR Art. 5(1)(e) on who was sent an event update or a guest reply, how and when (sc-207432). */
final readonly class MemberDeliveryEraser
{
    /** The limit is 90 days and the job runs once a day: two days short of it, so one failed night still leaves a run in time. */
    public const string KEPT_FOR = 'P88D';

    public const int BATCH_SIZE = 1000;

    public function __construct(
        private Connection $connection,
        private NotificationRegistry $notificationRegistry,
        private ClockInterface $clock,
    ) {
    }

    /** Each on its own outcome: one still waiting or being retried never keeps another member's. */
    public function eraseDeliveries(int $batchSize = self::BATCH_SIZE): int
    {
        return $this->eraseInBatches(
            <<<'SQL'
                WITH batch AS MATERIALIZED (
                    SELECT id
                    FROM notification_deliveries
                    WHERE type IN (:types)
                      AND finished_at <= :cutoff
                    LIMIT :batch
                    FOR UPDATE SKIP LOCKED
                )
                DELETE FROM notification_deliveries
                USING batch
                WHERE notification_deliveries.id = batch.id
                SQL,
            $batchSize,
        );
    }

    /** After the deliveries: a send goes once none of them is left. */
    public function eraseSends(int $batchSize = self::BATCH_SIZE): int
    {
        return $this->eraseInBatches(
            <<<'SQL'
                WITH batch AS MATERIALIZED (
                    SELECT s.id
                    FROM scheduled_notifications s
                    WHERE s.type IN (:types)
                      AND s.finished_at <= :cutoff
                      AND NOT EXISTS (SELECT 1 FROM notification_deliveries d WHERE d.scheduled_notification_id = s.id)
                    LIMIT :batch
                    FOR UPDATE OF s SKIP LOCKED
                )
                DELETE FROM scheduled_notifications
                USING batch
                WHERE scheduled_notifications.id = batch.id
                SQL,
            $batchSize,
        );
    }

    private function eraseInBatches(string $sql, int $batchSize): int
    {
        $forgetful = Vec\filter($this->notificationRegistry->types(), static fn (NotificationTypeInterface $type): bool => $type instanceof ForgetsSendsInterface);
        $parameters = [
            'types' => Vec\map($forgetful, static fn (NotificationTypeInterface $type): string => $type->name()),
            'cutoff' => $this->clock->now()->sub(new DateInterval(self::KEPT_FOR)),
            'batch' => $batchSize,
        ];
        $erased = 0;

        do {
            $batch = Type\int()->coerce($this->connection->executeStatement(
                $sql,
                $parameters,
                ['types' => ArrayParameterType::STRING, 'cutoff' => Types::DATETIME_IMMUTABLE, 'batch' => ParameterType::INTEGER],
            ));
            $erased += $batch;
        } while ($batch === $batchSize);

        return $erased;
    }
}
