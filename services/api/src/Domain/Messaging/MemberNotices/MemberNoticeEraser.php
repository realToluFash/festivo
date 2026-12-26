<?php

declare(strict_types=1);

namespace App\Domain\Messaging\MemberNotices;

use App\Domain\Messaging\AccountMail\AccountMailEraser;
use App\Domain\Messaging\Interfaces\ForgetsRecipientsInterface;
use App\Domain\Messaging\Interfaces\NamesPeopleInterface;
use App\Domain\Messaging\Interfaces\NotificationTypeInterface;
use App\Domain\Messaging\NotificationRegistry;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Doctrine\DBAL\Types\Types;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** UK GDPR Art. 5(1)(c) and (e) on what a notice to a member keeps once its send is over (sc-207391). The scheduled row stays: enquiry cleanup and reminders find it by its keys. */
final readonly class MemberNoticeEraser
{
    public const int BATCH_SIZE = 1000;

    public function __construct(
        private Connection $connection,
        private NotificationRegistry $notificationRegistry,
        private ClockInterface $clock,
    ) {
    }

    /** @return int how many stored copies lost a name */
    public function eraseNames(int $batchSize = self::BATCH_SIZE): int
    {
        $erased = 0;

        foreach ($this->notificationRegistry->types() as $type) {
            if (!$type instanceof NamesPeopleInterface) {
                continue;
            }

            foreach (Vec\keys($type->nameKeys()) as $key) {
                $erased += $this->eraseName($type->name(), $key, $batchSize);
            }
        }

        return $erased;
    }

    /** The account is being deleted: its name goes from every notice at once, sent or still to go, and an empty one is worded as a former member's. The row, its outcome and its clock stay (sc-206806). */
    public function forget(Uuid $user): void
    {
        foreach ($this->notificationRegistry->types() as $type) {
            foreach ($type instanceof NamesPeopleInterface ? $type->nameKeys() : [] as $name => $account) {
                if (null !== $account) {
                    $this->connection->executeStatement(
                        "UPDATE scheduled_notifications SET payload = jsonb_set(payload, CAST(:name AS text[]), '\"\"', false) WHERE type = :type AND payload #>> CAST(:account AS text[]) = :user",
                        ['name' => self::path($name), 'type' => $type->name(), 'account' => self::path($account), 'user' => $user->toRfc4122()],
                    );
                }
            }
        }
    }

    /** @return int how many deliveries were deleted; a bell item one of them wrote stays for the bell's own 90 days */
    public function eraseDeliveries(int $batchSize = self::BATCH_SIZE): int
    {
        $forgetful = Vec\filter($this->notificationRegistry->types(), static fn (NotificationTypeInterface $type): bool => $type instanceof ForgetsRecipientsInterface);
        $erased = 0;

        do {
            $batch = Type\int()->coerce($this->connection->executeStatement(
                <<<'SQL'
                    WITH batch AS MATERIALIZED (
                        SELECT d.id
                        FROM notification_deliveries d
                        JOIN scheduled_notifications s ON s.id = d.scheduled_notification_id
                        WHERE s.type IN (:types)
                          AND s.finished_at <= :cutoff
                          AND NOT EXISTS (
                              SELECT 1 FROM notification_deliveries o
                              WHERE o.scheduled_notification_id = s.id
                                AND (o.finished_at IS NULL OR o.finished_at > :cutoff)
                          )
                        LIMIT :batch
                        FOR UPDATE OF d SKIP LOCKED
                    )
                    DELETE FROM notification_deliveries
                    USING batch
                    WHERE notification_deliveries.id = batch.id
                    SQL,
                [
                    'types' => Vec\map($forgetful, static fn (NotificationTypeInterface $type): string => $type->name()),
                    'cutoff' => $this->cutoff(),
                    'batch' => $batchSize,
                ],
                ['types' => ArrayParameterType::STRING, 'cutoff' => Types::DATETIME_IMMUTABLE, 'batch' => ParameterType::INTEGER],
            ));
            $erased += $batch;
        } while ($batch === $batchSize);

        return $erased;
    }

    private function eraseName(string $type, string $key, int $batchSize): int
    {
        $erased = 0;

        do {
            $batch = Type\int()->coerce($this->connection->executeStatement(
                <<<'SQL'
                    WITH batch AS MATERIALIZED (
                        SELECT s.id
                        FROM scheduled_notifications s
                        WHERE s.type = :type
                          AND s.payload #>> CAST(:key AS text[]) IS NOT NULL
                          AND s.finished_at <= :cutoff
                          AND NOT EXISTS (
                              SELECT 1 FROM notification_deliveries d
                              WHERE d.scheduled_notification_id = s.id
                                AND (d.finished_at IS NULL OR d.finished_at > :cutoff)
                          )
                        LIMIT :batch
                        FOR UPDATE OF s SKIP LOCKED
                    )
                    UPDATE scheduled_notifications
                    SET payload = payload #- CAST(:key AS text[])
                    FROM batch
                    WHERE scheduled_notifications.id = batch.id
                    SQL,
                ['type' => $type, 'key' => self::path($key), 'cutoff' => $this->cutoff(), 'batch' => $batchSize],
                ['cutoff' => Types::DATETIME_IMMUTABLE, 'batch' => ParameterType::INTEGER],
            ));
            $erased += $batch;
        } while ($batch === $batchSize);

        return $erased;
    }

    private static function path(string $key): string
    {
        return '{' . Str\replace($key, '.', ',') . '}';
    }

    private function cutoff(): DateTimeImmutable
    {
        return $this->clock->now()->sub(new DateInterval(AccountMailEraser::KEPT_FOR));
    }
}
