<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Enum\CreditLedgerKind;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Math;
use Psl\Type;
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

    /** Credits a send took: from the account's included credits still open first, the month that ends soonest first, then from bought ones. */
    public function used(Uuid $accountId, Uuid $organisationId, int $credits, string $reference): void
    {
        if (0 === $credits) {
            return;
        }

        $now = $this->moment(null);

        if (!$this->write($accountId, $organisationId, CreditLedgerKind::Used, -$credits, $reference, $now)) {
            return;
        }

        $open = Type\vec(Type\shape(['id' => Type\string(), 'left' => Type\int()]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT id, amount - used AS left
                FROM included_credit_grants
                WHERE billing_account_id = :account AND lapsed_at IS NULL AND period_start <= :now AND period_end > :now AND used < amount
                ORDER BY period_end, id
                FOR UPDATE
                SQL,
            ['account' => $accountId->toRfc4122(), 'now' => $now],
            ['now' => Types::DATETIME_IMMUTABLE],
        ));
        $left = $credits;

        foreach ($open as $grant) {
            if ($left <= 0) {
                break;
            }

            $taken = Math\minva($left, $grant['left']);
            $this->connection->executeStatement('UPDATE included_credit_grants SET used = used + :taken WHERE id = :id', ['taken' => $taken, 'id' => $grant['id']]);
            $left -= $taken;
        }
    }

    private function moment(?DateTimeImmutable $at): DateTimeImmutable
    {
        $at = ($at ?? $this->clock->now())->setTimezone(new DateTimeZone('UTC'));

        return $at->setTime((int) $at->format('G'), (int) $at->format('i'), (int) $at->format('s'));
    }
}
