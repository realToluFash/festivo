<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter;

use App\Domain\Billing\Model\CreditLine;
use App\Domain\Billing\Model\CreditLinePage;
use App\Domain\Billing\Model\CreditLinesBefore;
use App\Enum\CreditCorrectionKind;
use App\Enum\CreditCorrectionStatus;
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
    private const string AT = 'Y-m-d H:i:s';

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
                    WHERE e.billing_account_id = :account AND e.kind IN ('bought', 'included', 'lapsed', 'refunded', 'granted', 'moved', 'reversed', 'restored')
                    UNION ALL
                    SELECT 'used:' || u.kind || ':' || day.local::text, 'used', SUM(e.credits), MAX(e.occurred_at), u.kind, SUM(u.quantity - u.included_quantity)
                    FROM credit_ledger_entries e
                    JOIN usage_records u ON e.reference = 'usage/' || u.id::text
                    CROSS JOIN LATERAL (SELECT ((e.occurred_at AT TIME ZONE 'UTC') AT TIME ZONE :zone)::date AS local) day
                    WHERE e.billing_account_id = :account AND e.kind = 'used' AND u.kind IN ('whatsapp', 'sms', 'ai_request', 'floor_plan')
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

    /** @return ?array{credits: positive-int, units: int} what one channel's sends took between two moments in UTC; null when they took nothing */
    public function usedWithin(Uuid $accountId, UsageKind $channel, DateTimeImmutable $from, DateTimeImmutable $until): ?array
    {
        $row = Type\shape(['credits' => Type\nullable(Type\int()), 'units' => Type\nullable(Type\int())])->coerce($this->connection->fetchAssociative(
            <<<'SQL'
                SELECT (-SUM(e.credits))::int AS credits, SUM(u.quantity - u.included_quantity)::int AS units
                FROM credit_ledger_entries e
                JOIN usage_records u ON e.reference = 'usage/' || u.id::text
                WHERE e.billing_account_id = :account AND e.kind = 'used' AND u.kind = :channel
                  AND e.occurred_at >= CAST(:from AS timestamp) AND e.occurred_at < CAST(:until AS timestamp)
                SQL,
            ['account' => $accountId->toRfc4122(), 'channel' => $channel->value, 'from' => $from->format(self::AT), 'until' => $until->format(self::AT)],
        ));

        return null === $row['credits'] || $row['credits'] <= 0 ? null : ['credits' => $row['credits'], 'units' => $row['units'] ?? 0];
    }

    /** What applied credit backs on the account count against one channel's sends between two moments in UTC (sc-169340): for each stretch they cover, the smaller of what they returned and the sends it shares with these. */
    public function creditedBackWithin(Uuid $accountId, UsageKind $channel, DateTimeImmutable $from, DateTimeImmutable $until): int
    {
        return Type\int()->coerce($this->connection->fetchOne(
            <<<'SQL'
                WITH stretches AS (
                    SELECT covers_from, covers_until, SUM(credits) AS returned
                    FROM credit_corrections
                    WHERE billing_account_id = :account AND kind = :kind AND status = :applied AND channel = :channel
                      AND covers_from < CAST(:until AS timestamp) AND covers_until > CAST(:from AS timestamp)
                    GROUP BY covers_from, covers_until
                )
                SELECT COALESCE(SUM(LEAST(st.returned, shared.credits)), 0)::int
                FROM stretches st
                CROSS JOIN LATERAL (
                    SELECT COALESCE(-SUM(e.credits), 0) AS credits
                    FROM credit_ledger_entries e
                    JOIN usage_records u ON e.reference = 'usage/' || u.id::text
                    WHERE e.billing_account_id = :account AND e.kind = 'used' AND u.kind = :channel
                      AND e.occurred_at >= GREATEST(st.covers_from, CAST(:from AS timestamp))
                      AND e.occurred_at < LEAST(st.covers_until, CAST(:until AS timestamp))
                ) shared
                SQL,
            [
                'account' => $accountId->toRfc4122(),
                'channel' => $channel->value,
                'from' => $from->format(self::AT),
                'until' => $until->format(self::AT),
                'kind' => CreditCorrectionKind::CreditBack->value,
                'applied' => CreditCorrectionStatus::Applied->value,
            ],
        ));
    }

    /** @return list<array{channel: string, day: string, credits: int}> what applied credit backs count against each channel's day of sends, as one organisation's time zone groups them */
    public function creditedBackByDay(Uuid $accountId, string $timeZone): array
    {
        return Type\vec(Type\shape(['channel' => Type\string(), 'day' => Type\string(), 'credits' => Type\int()]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                WITH stretches AS (
                    SELECT channel, covers_from, covers_until, SUM(credits) AS returned
                    FROM credit_corrections
                    WHERE billing_account_id = :account AND kind = :kind AND status = :applied
                    GROUP BY channel, covers_from, covers_until
                ),
                shared AS (
                    SELECT u.kind AS channel, ((e.occurred_at AT TIME ZONE 'UTC') AT TIME ZONE :zone)::date AS day, MIN(st.returned) AS returned, -SUM(e.credits) AS credits
                    FROM credit_ledger_entries e
                    JOIN usage_records u ON e.reference = 'usage/' || u.id::text
                    JOIN stretches st ON st.channel = u.kind AND e.occurred_at >= st.covers_from AND e.occurred_at < st.covers_until
                    WHERE e.billing_account_id = :account AND e.kind = 'used'
                    GROUP BY u.kind, day, st.covers_from, st.covers_until
                )
                SELECT channel, to_char(day, 'YYYY-MM-DD') AS day, SUM(LEAST(returned, credits))::int AS credits
                FROM shared
                GROUP BY channel, day
                SQL,
            ['account' => $accountId->toRfc4122(), 'zone' => $timeZone, 'kind' => CreditCorrectionKind::CreditBack->value, 'applied' => CreditCorrectionStatus::Applied->value],
        ));
    }
}
