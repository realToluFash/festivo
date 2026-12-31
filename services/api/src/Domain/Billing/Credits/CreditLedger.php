<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Enum\CreditLedgerKind;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Math;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** The one writer of a billing account's credits (sc-3932): a trigger adds each line to the balance. Callers hold the account's row lock, as the meter does. */
final readonly class CreditLedger
{
    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /** @return bool false when a line of that kind already answers for `$reference`, and nothing changes */
    public function write(Uuid $accountId, ?Uuid $organisationId, CreditLedgerKind $kind, int $credits, string $reference, ?DateTimeImmutable $at = null): bool
    {
        return 1 === $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO credit_ledger_entries (id, billing_account_id, organisation_id, kind, credits, reference, occurred_at)
                VALUES (:id, :account, :organisation, :kind, :credits, :reference, :at)
                ON CONFLICT (kind, reference) DO NOTHING
                SQL,
            [
                'id' => Uuid::v7()->toRfc4122(),
                'account' => $accountId->toRfc4122(),
                'organisation' => $organisationId?->toRfc4122(),
                'kind' => $kind->value,
                'credits' => $credits,
                'reference' => $reference,
                'at' => $this->moment($at),
            ],
            ['at' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** Credits a send took: from what an ended month keeps for its hold, then from the account's included credits still open that no other hold keeps, the month that ends soonest first, then from bought ones. */
    public function used(Uuid $accountId, Uuid $organisationId, int $credits, string $reference, ?Uuid $reservationId = null): void
    {
        if (0 === $credits) {
            return;
        }

        $now = $this->moment(null);

        if (!$this->write($accountId, $organisationId, CreditLedgerKind::Used, -$credits, $reference, $now)) {
            return;
        }

        $left = $credits - (null === $reservationId ? 0 : $this->takeKept($reservationId, $credits));
        $open = Type\vec(Type\shape(['id' => Type\string(), 'left' => Type\int()]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT g.id, g.amount - g.used - (SELECT COALESCE(SUM(h.credits), 0) FROM included_credit_holds h WHERE h.included_credit_grant_id = g.id)::int AS left
                FROM included_credit_grants g
                WHERE g.billing_account_id = :account AND g.lapsed_at IS NULL AND g.period_start <= :now AND g.period_end > :now AND g.used < g.amount
                ORDER BY g.period_end, g.id
                FOR UPDATE OF g
                SQL,
            ['account' => $accountId->toRfc4122(), 'now' => $now],
            ['now' => Types::DATETIME_IMMUTABLE],
        ));

        foreach ($open as $grant) {
            if ($left <= 0) {
                break;
            }

            $taken = Math\minva($left, $grant['left']);
            $this->connection->executeStatement('UPDATE included_credit_grants SET used = used + :taken WHERE id = :id', ['taken' => $taken, 'id' => $grant['id']]);
            $left -= $taken;
        }
    }

    /** Once part of a hold is settled or given back (sc-222309): what an ended month kept for it, beyond what the month still allows, lapses. The caller holds the account's row lock and has already lowered `credits_held`. */
    public function letGo(Uuid $accountId, Uuid $reservationId, int $stillHeld): void
    {
        foreach ($this->keptFor($reservationId) as $month) {
            $keeps = Math\minva($month['credits'], $stillHeld);
            $stillHeld -= $keeps;
            $this->keep($reservationId, $month['id'], $keeps);
            $freed = self::beyondAllowance($month, $accountId, $keeps);

            if (0 === $freed) {
                continue;
            }

            $this->connection->executeStatement('UPDATE included_credit_grants SET amount = amount - :freed WHERE id = :id', ['freed' => $freed, 'id' => $month['id']]);
            $lapsed = Math\minva($freed, Type\int()->coerce($this->connection->fetchOne('SELECT credit_balance - credits_held FROM billing_accounts WHERE id = :id', ['id' => $accountId->toRfc4122()])));

            if ($lapsed > 0) {
                $this->write($accountId, Uuid::fromString($month['organisation']), CreditLedgerKind::Lapsed, -$lapsed, 'lapsed/' . $month['id'] . '/' . Uuid::v7()->toRfc4122());
            }
        }
    }

    /**
     * What `letGo` would lapse if those of these holds on the account were given back now, without giving any back.
     *
     * @param list<Uuid> $reservationIds
     */
    public function lapsingWith(Uuid $accountId, array $reservationIds): int
    {
        $months = Type\vec(Type\shape([
            'account' => Type\string(),
            'amount' => Type\int(),
            'used' => Type\int(),
            'allowed' => Type\int(),
            'credits' => Type\int(),
            'kept' => Type\int(),
        ]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                WITH given AS (SELECT id FROM usage_reservations WHERE billing_account_id = :account AND id IN (:reservations))
                SELECT g.billing_account_id AS account, g.amount, g.used, COALESCE(g.kept_amount, g.amount) AS allowed,
                       (SUM(h.credits) FILTER (WHERE h.reservation_id IN (SELECT id FROM given)))::int AS credits, SUM(h.credits)::int AS kept
                FROM included_credit_grants g
                JOIN included_credit_holds h ON h.included_credit_grant_id = g.id
                WHERE g.id IN (SELECT included_credit_grant_id FROM included_credit_holds WHERE reservation_id IN (SELECT id FROM given))
                GROUP BY g.id
                SQL,
            ['account' => $accountId->toRfc4122(), 'reservations' => Vec\map($reservationIds, static fn (Uuid $id): string => $id->toRfc4122())],
            ['reservations' => ArrayParameterType::STRING],
        ));
        $lapsing = 0;

        foreach ($months as $month) {
            $lapsing += self::beyondAllowance($month, $accountId, 0);
        }

        return $lapsing;
    }

    /**
     * @param array{account: string, amount: int, used: int, allowed: int, credits: int, kept: int, ...} $month `credits` for what is let go, `kept` for every hold
     *
     * @return int<0, max> what the month no longer allows once only `$keeps` of those credits stay held
     */
    private static function beyondAllowance(array $month, Uuid $accountId, int $keeps): int
    {
        $needed = $month['used'] + $month['kept'] - $month['credits'] + $keeps;
        // A month carried to another account left these credits behind on the hold's, where its allowance no longer counts.
        $allowed = $month['account'] === $accountId->toRfc4122() ? $month['allowed'] : $month['amount'] - $month['credits'] + $keeps;

        return Math\maxva(0, $month['amount'] - Math\maxva($allowed, $needed));
    }

    /** @return int how many of `$credits` the ended months that keep this hold paid */
    private function takeKept(Uuid $reservationId, int $credits): int
    {
        $left = $credits;

        foreach ($this->keptFor($reservationId) as $month) {
            $taken = Math\minva($left, $month['credits']);
            $left -= $taken;
            $this->connection->executeStatement('UPDATE included_credit_grants SET used = used + :taken WHERE id = :id', ['taken' => $taken, 'id' => $month['id']]);
            $this->keep($reservationId, $month['id'], $month['credits'] - $taken);
        }

        return $credits - $left;
    }

    /** @return list<array{id: string, account: string, organisation: string, amount: int, used: int, allowed: int, credits: int, kept: int}> the ended months keeping credits for this hold: `credits` for it, `kept` for every hold */
    private function keptFor(Uuid $reservationId): array
    {
        return Type\vec(Type\shape([
            'id' => Type\string(),
            'account' => Type\string(),
            'organisation' => Type\string(),
            'amount' => Type\int(),
            'used' => Type\int(),
            'allowed' => Type\int(),
            'credits' => Type\int(),
            'kept' => Type\int(),
        ]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT g.id, g.billing_account_id AS account, g.organisation_id AS organisation, g.amount, g.used, COALESCE(g.kept_amount, g.amount) AS allowed, h.credits,
                       (SELECT SUM(every.credits) FROM included_credit_holds every WHERE every.included_credit_grant_id = g.id)::int AS kept
                FROM included_credit_holds h
                JOIN included_credit_grants g ON g.id = h.included_credit_grant_id
                WHERE h.reservation_id = :reservation
                ORDER BY g.period_end, g.id
                FOR UPDATE OF g
                SQL,
            ['reservation' => $reservationId->toRfc4122()],
        ));
    }

    private function keep(Uuid $reservationId, string $grantId, int $credits): void
    {
        $this->connection->executeStatement(
            0 === $credits
                ? 'DELETE FROM included_credit_holds WHERE reservation_id = :reservation AND included_credit_grant_id = :grant'
                : 'UPDATE included_credit_holds SET credits = :credits WHERE reservation_id = :reservation AND included_credit_grant_id = :grant',
            ['reservation' => $reservationId->toRfc4122(), 'grant' => $grantId, ...(0 === $credits ? [] : ['credits' => $credits])],
        );
    }

    private function moment(?DateTimeImmutable $at): DateTimeImmutable
    {
        $at = ($at ?? $this->clock->now())->setTimezone(new DateTimeZone('UTC'));

        return $at->setTime((int) $at->format('G'), (int) $at->format('i'), (int) $at->format('s'));
    }
}
