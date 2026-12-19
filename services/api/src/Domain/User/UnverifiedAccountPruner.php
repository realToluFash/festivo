<?php

declare(strict_types=1);

namespace App\Domain\User;

use App\Enum\AccountOrigin;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\ParameterType;
use Doctrine\DBAL\Types\Types;
use Psr\Clock\ClockInterface;

/** Deletes the accounts nobody can sign in to: a week old, no email address or mobile number proved, and no live session on an old door-code account, whose device is its only way in (sc-154617). */
final readonly class UnverifiedAccountPruner
{
    public const string LIFETIME = '7 days';

    public const int BATCH_SIZE = 1000;

    private const string NO_WAY_IN = <<<'SQL'
        created_at < :cutoff
        AND NOT EXISTS (
            SELECT 1 FROM email_addresses e WHERE e.user_id = users.id AND e.verified_at IS NOT NULL
        )
        AND NOT EXISTS (
            SELECT 1 FROM phone_numbers p WHERE p.user_id = users.id AND p.verified_at IS NOT NULL
        )
        AND NOT (
            origin = :door_code
            AND NOT EXISTS (SELECT 1 FROM email_addresses e WHERE e.user_id = users.id)
            AND NOT EXISTS (SELECT 1 FROM phone_numbers p WHERE p.user_id = users.id)
            AND EXISTS (
                SELECT 1 FROM refresh_tokens t
                WHERE t.user_id = users.id AND t.revoked_at IS NULL AND t.expires_at > :now
            )
        )
        SQL;

    private const array TYPES = [
        'cutoff' => Types::DATETIME_IMMUTABLE,
        'now' => Types::DATETIME_IMMUTABLE,
        'door_code' => Types::STRING,
    ];

    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    public function countPrunable(): int
    {
        $count = $this->connection->fetchOne(
            'SELECT COUNT(*) FROM users WHERE ' . self::NO_WAY_IN,
            $this->parameters(),
            self::TYPES,
        );

        return (int) $count;
    }

    /** Addresses, phones, codes and sessions go with each account, by the foreign keys' cascade. */
    public function prune(int $batchSize = self::BATCH_SIZE): int
    {
        $parameters = $this->parameters();
        $deleted = 0;

        do {
            $batch = (int) $this->connection->executeStatement(
                // As an IN (…) subquery the planner may run it once per row, past the limit, and the loop then stops early.
                'WITH batch AS MATERIALIZED (SELECT id FROM users WHERE '
                . self::NO_WAY_IN
                . ' LIMIT :batch FOR UPDATE SKIP LOCKED) DELETE FROM users USING batch WHERE users.id = batch.id',
                [...$parameters, 'batch' => $batchSize],
                [...self::TYPES, 'batch' => ParameterType::INTEGER],
            );

            $deleted += $batch;
        } while ($batch === $batchSize);

        return $deleted;
    }

    /** @return array{cutoff: DateTimeImmutable, now: DateTimeImmutable, door_code: string} */
    private function parameters(): array
    {
        $now = $this->clock->now();

        return [
            'cutoff' => $now->modify('-' . self::LIFETIME),
            'now' => $now,
            'door_code' => AccountOrigin::DoorCode->value,
        ];
    }
}
