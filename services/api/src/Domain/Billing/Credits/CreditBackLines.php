<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Domain\Billing\Credits\Model\CreditBackLine;
use App\Enum\CreditCorrectionKind;
use App\Enum\CreditCorrectionStatus;
use App\Enum\UsageKind;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Regex;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** What a WhatsApp or SMS use line took, and what applied credit backs on the whole account count against it: for each stretch they cover, the smaller of what they returned and the sends the line shares with it (sc-169340). */
final readonly class CreditBackLines
{
    private const string KEY = '/^used:(whatsapp|sms):(\d{4}-\d{2}-\d{2})$/';
    private const string AT = 'Y-m-d H:i:s';

    public function __construct(
        private Connection $connection,
    ) {
    }

    /** @return ?array{0: UsageKind, 1: DateTimeImmutable} the channel and date a line's key names; null for any other line */
    public static function named(string $key): ?array
    {
        $match = Regex\first_match($key, self::KEY);

        if (null === $match) {
            return null;
        }

        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $match[2], new DateTimeZone('UTC'));

        return false === $date || $date->format('Y-m-d') !== $match[2] ? null : [UsageKind::from($match[1]), $date];
    }

    public static function keyOf(UsageKind $channel, DateTimeImmutable $date): string
    {
        return 'used:' . $channel->value . ':' . $date->format('Y-m-d');
    }

    /** null when the account sent nothing on that channel in that organisation's day */
    public function line(Uuid $accountId, UsageKind $channel, DateTimeImmutable $date, string $timeZone): ?CreditBackLine
    {
        $zone = new DateTimeZone($timeZone);
        $from = new DateTimeImmutable($date->format('Y-m-d') . ' 00:00:00', $zone);

        return $this->within($accountId, $channel, $date, $from->setTimezone(new DateTimeZone('UTC')), $from->modify('+1 day')->setTimezone(new DateTimeZone('UTC')));
    }

    /** The line a credit back keeps, over the stretch it was made on whatever its organisation's time zone is now; null when nothing was sent in it. */
    public function within(Uuid $accountId, UsageKind $channel, DateTimeImmutable $date, DateTimeImmutable $from, DateTimeImmutable $until): ?CreditBackLine
    {
        $parameters = ['account' => $accountId->toRfc4122(), 'channel' => $channel->value, 'from' => $from->format(self::AT), 'until' => $until->format(self::AT)];
        $used = Type\shape(['credits' => Type\nullable(Type\int()), 'units' => Type\nullable(Type\int())])->coerce($this->connection->fetchAssociative(
            <<<'SQL'
                SELECT (-SUM(e.credits))::int AS credits, SUM(u.quantity - u.included_quantity)::int AS units
                FROM credit_ledger_entries e
                JOIN usage_records u ON e.reference = 'usage/' || u.id::text
                WHERE e.billing_account_id = :account AND e.kind = 'used' AND u.kind = :channel
                  AND e.occurred_at >= CAST(:from AS timestamp) AND e.occurred_at < CAST(:until AS timestamp)
                SQL,
            $parameters,
        ));

        if (null === $used['credits'] || $used['credits'] <= 0) {
            return null;
        }

        $returned = Type\int()->coerce($this->connection->fetchOne(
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
            [...$parameters, 'kind' => CreditCorrectionKind::CreditBack->value, 'applied' => CreditCorrectionStatus::Applied->value],
        ));

        return new CreditBackLine($channel, $date, $from, $until, $used['units'] ?? 0, $used['credits'], $returned);
    }

    /** @return array<string, int> what applied credit backs count against each use line as one organisation's time zone groups them, by the line's key */
    public function returned(Uuid $accountId, string $timeZone): array
    {
        $rows = Type\vec(Type\shape(['channel' => Type\string(), 'day' => Type\string(), 'credits' => Type\int()]))->coerce($this->connection->fetchAllAssociative(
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

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => ['used:' . $row['channel'] . ':' . $row['day'], $row['credits']]));
    }
}
