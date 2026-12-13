<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter;

use App\Domain\Billing\Model\CreditLine;
use App\Domain\Billing\Model\CreditLinePage;
use App\Domain\Billing\Model\CreditLinesBefore;
use App\Enum\UsageKind;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** A billing account's ledger as the Credits card and All credit entries list it (sc-99054): newest first, a day's use of a channel one line in the organisation's time zone, and a line of 0 credits none. */
final readonly class CreditLineReader
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    /** @param positive-int $limit */
    public function read(Uuid $accountId, string $timeZone, int $limit, ?CreditLinesBefore $before = null): CreditLinePage
    {
        $rows = Type\vec(Type\shape([
            'key' => Type\string(),
            'kind' => Type\string(),
            'credits' => Type\int(),
            'at' => Type\string(),
            'channel' => Type\nullable(Type\string()),
            'units' => Type\nullable(Type\int()),
        ]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                WITH lines AS (
                    SELECT e.id::text AS line_key, e.kind, e.credits::bigint AS credits, e.occurred_at AS written_at, NULL::text AS channel, NULL::bigint AS units
                    FROM credit_ledger_entries e
                    WHERE e.billing_account_id = :account AND e.kind IN ('bought', 'included', 'lapsed', 'refunded', 'granted', 'moved')
                    UNION ALL
                    SELECT 'used:' || u.kind || ':' || day.local::text, 'used', SUM(e.credits), MAX(e.occurred_at), u.kind, SUM(u.quantity - u.included_quantity)
                    FROM credit_ledger_entries e
                    JOIN usage_records u ON e.reference = 'usage/' || u.id::text
                    CROSS JOIN LATERAL (SELECT ((e.occurred_at AT TIME ZONE 'UTC') AT TIME ZONE :zone)::date AS local) day
                    WHERE e.billing_account_id = :account AND e.kind = 'used' AND u.kind IN ('whatsapp', 'sms', 'ai_request')
                    GROUP BY u.kind, day.local
                )
                SELECT line_key AS key, kind, credits::int AS credits, to_char(written_at, 'YYYY-MM-DD"T"HH24:MI:SS') AS at, channel, units::int AS units
                FROM lines
                WHERE credits <> 0 AND (CAST(:before_at AS timestamp) IS NULL OR (written_at, line_key) < (CAST(:before_at AS timestamp), CAST(:before_key AS text)))
                ORDER BY written_at DESC, line_key DESC
                LIMIT :take
                SQL,
            [
                'account' => $accountId->toRfc4122(),
                'zone' => $timeZone,
                'before_at' => $before?->at,
                'before_key' => $before?->key,
                'take' => $limit + 1,
            ],
            ['before_at' => Types::DATETIME_IMMUTABLE, 'take' => Types::INTEGER],
        ));

        $lines = Vec\map(Vec\take($rows, $limit), static fn (array $row): CreditLine => new CreditLine(
            $row['key'],
            $row['kind'],
            $row['credits'],
            new DateTimeImmutable($row['at'], new DateTimeZone('UTC')),
            $row['channel'],
            $row['units'],
        ));
        $last = Iter\last($lines);

        return new CreditLinePage($lines, Iter\count($rows) > $limit && null !== $last ? new CreditLinesBefore($last->at, $last->key) : null);
    }

    /** @return ?array{credits: positive-int, units: int} what one channel's line for a day took, as `read` lines it; null when it took nothing */
    public function usedOn(Uuid $accountId, UsageKind $channel, DateTimeImmutable $date, string $timeZone): ?array
    {
        $row = Type\shape(['used' => Type\nullable(Type\int()), 'units' => Type\nullable(Type\int())])->coerce($this->connection->fetchAssociative(
            <<<'SQL'
                SELECT (-SUM(e.credits))::int AS used, SUM(u.quantity - u.included_quantity)::int AS units
                FROM credit_ledger_entries e
                JOIN usage_records u ON e.reference = 'usage/' || u.id::text
                WHERE e.billing_account_id = :account AND e.kind = 'used' AND u.kind = :channel
                  AND ((e.occurred_at AT TIME ZONE 'UTC') AT TIME ZONE :zone)::date = CAST(:day AS date)
                SQL,
            ['account' => $accountId->toRfc4122(), 'channel' => $channel->value, 'zone' => $timeZone, 'day' => $date->format('Y-m-d')],
        ));

        return null === $row['used'] || $row['used'] <= 0 ? null : ['credits' => $row['used'], 'units' => $row['units'] ?? 0];
    }
}
