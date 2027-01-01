<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\Meter\Exception\BeforeTheFirstPeriod;
use App\Domain\Billing\Meter\Model\SubscriptionPeriod;
use App\Domain\Billing\Meter\SubscriptionPeriods;
use App\Domain\Billing\Meter\UsageMeter;
use App\Entity\Subscription;
use App\Enum\CatalogueLimit;
use App\Enum\CreditLedgerKind;
use App\Enum\Plan;
use App\Repository\SubscriptionRepository;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Math;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Symfony\Component\Uid\Uuid;

/** Each organisation's included credits a month (sc-3932): what a month left unused lapses when it ends, but never more than the account has free, so a pending send keeps what it set aside. What an ended month keeps for a hold is that hold's alone, and lapses with whatever part of it is given back (sc-222309). */
final readonly class IncludedCredits
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private SubscriptionRepository $subscriptionRepository,
        private SubscriptionPeriods $subscriptionPeriods,
        private CreditLedger $creditLedger,
        private UsageMeter $usageMeter,
        private Catalogue $catalogue,
        private Entitlements $entitlements,
        private HeldForCredits $heldForCredits,
        private ClockInterface $clock,
        private LoggerInterface $logger,
    ) {
    }

    /** @return array{lapsed: int, renewed: int} how many months lapsed and how many began */
    public function bringUpToDate(): array
    {
        $lapsed = $this->lapseEnded();
        $now = $this->now();
        $connection = $this->entityManager->getConnection();

        $due = Type\vec(Type\string())->coerce($connection->fetchFirstColumn(
            <<<'SQL'
                SELECT s.organisation_id
                FROM subscriptions s
                JOIN organisations o ON o.id = s.organisation_id AND o.deleted_at IS NULL
                WHERE NOT EXISTS (
                    SELECT 1 FROM included_credit_grants g
                    WHERE g.organisation_id = s.organisation_id AND g.period_start <= :now AND g.period_end > :now
                )
                ORDER BY s.organisation_id
                SQL,
            ['now' => $now],
            ['now' => Types::DATETIME_IMMUTABLE],
        ));
        $renewed = 0;

        foreach ($due as $organisationId) {
            $renewed += $this->renew($this->subscriptionRepository->findCurrentOf(Uuid::fromString($organisationId)), $now) ? 1 : 0;
        }

        return ['lapsed' => $lapsed, 'renewed' => $renewed];
    }

    /** @return int how many months lapsed */
    public function lapseEnded(): int
    {
        $now = $this->now();
        $ended = Type\vec(Type\string())->coerce($this->entityManager->getConnection()->fetchFirstColumn(
            'SELECT id FROM included_credit_grants WHERE lapsed_at IS NULL AND period_end <= :now ORDER BY period_end, id',
            ['now' => $now],
            ['now' => Types::DATETIME_IMMUTABLE],
        ));

        foreach ($ended as $id) {
            $this->lapse($id, $now);
        }

        return Iter\count($ended);
    }

    /** @return bool whether a month began for it now */
    public function renew(Subscription $subscription, ?DateTimeImmutable $at = null): bool
    {
        $now = $at ?? $this->now();
        $account = $subscription->getBillingAccount();
        $organisation = $subscription->getOrganisation();

        return $this->entityManager->getConnection()->transactional(function () use ($subscription, $account, $organisation, $now): bool {
            $this->lockAccount($account->getId());
            // Read under the lock: a plan that ended while this waited for it left no month to cut, and its entitlement can still be cached.
            $this->entityManager->refresh($subscription);
            $this->entitlements->forget($organisation->getId());

            try {
                $inForce = $this->subscriptionPeriods->containing($subscription, $now);
            } catch (BeforeTheFirstPeriod) {
                return false;
            }

            $amount = $inForce->terms->limit(CatalogueLimit::Credits)->allowance->amount ?? 0;
            $id = Uuid::v7();
            $made = $this->entityManager->getConnection()->executeStatement(
                <<<'SQL'
                    INSERT INTO included_credit_grants (id, billing_account_id, organisation_id, period_start, period_end, amount, used)
                    VALUES (:id, :account, :organisation, :start, :end, :amount, 0)
                    ON CONFLICT (organisation_id, period_start) DO NOTHING
                    SQL,
                [
                    'id' => $id->toRfc4122(),
                    'account' => $account->getId()->toRfc4122(),
                    'organisation' => $organisation->getId()->toRfc4122(),
                    'start' => $inForce->period->start,
                    'end' => $inForce->period->end,
                    'amount' => $amount,
                ],
                ['start' => Types::DATETIME_IMMUTABLE, 'end' => Types::DATETIME_IMMUTABLE],
            );

            if (0 === $made) {
                return false;
            }

            if (0 < $amount) {
                $this->creditLedger->write($account->getId(), $organisation->getId(), CreditLedgerKind::Included, $amount, 'included/' . $id->toRfc4122(), $inForce->period->start > $now ? $now : $inForce->period->start);
            }

            return true;
        });
    }

    /** A plan that ended before its month did leaves the month what Free includes, and a message not yet handed over loses its credits as it does to a pack's refund (sc-201663). */
    public function planEnded(Subscription $subscription): void
    {
        $now = $this->now();
        $account = $subscription->getBillingAccount()->getId();
        $organisation = $subscription->getOrganisation()->getId()->toRfc4122();
        $free = $this->catalogue->plansVersion($subscription->getCatalogueVersion()->getId())->plan(Plan::Free)->limit(CatalogueLimit::Credits)->allowance->amount ?? 0;

        $this->entityManager->getConnection()->transactional(function () use ($now, $account, $organisation, $free): void {
            $connection = $this->entityManager->getConnection();
            $balance = $this->lockAccount($account);
            $available = $balance['credit_balance'] - $this->usageMeter->spokenFor($account);

            foreach ($this->keepForHolds($account, $organisation, $this->openMonths($account, $now), underWayOnly: true) as $grant) {
                $allowed = Math\minva($grant['kept_amount'] ?? $free, $free);
                $amount = Math\minva($grant['amount'], Math\maxva($allowed, $grant['used'] + $grant['held']));
                $taken = Math\minva($grant['amount'] - $amount, $available);
                $connection->executeStatement('UPDATE included_credit_grants SET amount = :amount, kept_amount = :allowed WHERE id = :id', ['amount' => $amount, 'allowed' => $allowed, 'id' => $grant['id']]);

                if ($taken <= 0) {
                    continue;
                }

                $available -= $taken;
                // The month's own end writes `lapsed/<grant>`, and a reference is written once.
                $this->creditLedger->write($account, Uuid::fromString($organisation), CreditLedgerKind::Lapsed, -$taken, 'lapsed/' . $grant['id'] . '/' . Uuid::v7()->toRfc4122(), $now);
                $this->logger->info('A plan ended before its month of included credits did.', ['grantId' => $grant['id'], 'lapsed' => $taken]);
            }

            $this->usageMeter->unfund($account);
        });
    }

    /** A paid plan bought from Free starts a month of its own with all its credits, and what the month before it had free lapses (sc-220349). Call it once, in the transaction that starts the plan, with the subscription's row locked. */
    public function planStarted(Subscription $subscription): void
    {
        $now = $this->now();
        $account = $subscription->getBillingAccount()->getId();
        $organisation = $subscription->getOrganisation()->getId();
        $month = SubscriptionPeriod::containing($subscription->getPeriodStart(), $now);
        $amount = $this->catalogue->plansVersion($subscription->getCatalogueVersion()->getId())->plan($subscription->getPlan())->limit(CatalogueLimit::Credits)->allowance->amount ?? 0;

        $this->entityManager->getConnection()->transactional(function () use ($now, $account, $organisation, $month, $amount): void {
            $this->closeMonthsBefore($month, $account, $organisation, $now);

            // An organisation has one month per start, and one still paying for holds is not the new month: it steps aside.
            $this->entityManager->getConnection()->executeStatement(
                "UPDATE included_credit_grants SET period_start = period_start - INTERVAL '1 second' WHERE organisation_id = :organisation AND period_start = :start AND lapsed_at IS NULL",
                ['organisation' => $organisation->toRfc4122(), 'start' => $month->start],
                ['start' => Types::DATETIME_IMMUTABLE],
            );

            // A contract signed the day after another ended starts at the very moment Free's month did, and takes that month over.
            $grant = Type\string()->coerce($this->entityManager->getConnection()->fetchOne(
                <<<'SQL'
                    INSERT INTO included_credit_grants AS held (id, billing_account_id, organisation_id, period_start, period_end, amount, used)
                    VALUES (:id, :account, :organisation, :start, :end, :amount, 0)
                    ON CONFLICT (organisation_id, period_start) DO UPDATE
                    SET amount = held.amount + EXCLUDED.amount, period_end = EXCLUDED.period_end, lapsed_at = NULL, kept_amount = NULL
                    RETURNING id
                    SQL,
                [
                    'id' => Uuid::v7()->toRfc4122(),
                    'account' => $account->toRfc4122(),
                    'organisation' => $organisation->toRfc4122(),
                    'start' => $month->start,
                    'end' => $month->end,
                    'amount' => $amount,
                ],
                ['start' => Types::DATETIME_IMMUTABLE, 'end' => Types::DATETIME_IMMUTABLE],
            ));

            if ($amount > 0) {
                $this->creditLedger->write($account, $organisation, CreditLedgerKind::Included, $amount, 'included/' . $grant . '/' . Uuid::v7()->toRfc4122(), $now);
                $this->heldForCredits->release($account);
            }

            $this->logger->info('A paid plan started its own month of included credits.', ['grantId' => $grant, 'amount' => $amount]);
        });
    }

    /** What pending sends hold stays in the old month, which pays for them as it would have; with nothing held it lapses now. */
    private function closeMonthsBefore(SubscriptionPeriod $month, Uuid $account, Uuid $organisation, DateTimeImmutable $now): void
    {
        $balance = $this->lockAccount($account);
        $available = $balance['credit_balance'] - $balance['credits_held'];

        foreach ($this->keepForHolds($account, $organisation->toRfc4122(), $this->openMonths($account, $now)) as $grant) {
            $taken = Math\maxva(0, Math\minva($grant['amount'] - $grant['used'] - $grant['held'], $available));
            $available -= $taken;
            // Never open past the new month, or it would stand in for the one after it.
            $this->entityManager->getConnection()->executeStatement(
                'UPDATE included_credit_grants SET amount = :amount, kept_amount = 0, period_end = LEAST(period_end, :end), lapsed_at = :lapsed WHERE id = :id',
                ['amount' => $grant['used'] + $grant['held'], 'end' => $month->end, 'lapsed' => 0 === $grant['held'] ? $now : null, 'id' => $grant['id']],
                ['end' => Types::DATETIME_IMMUTABLE, 'lapsed' => Types::DATETIME_IMMUTABLE],
            );

            if ($taken > 0) {
                $this->creditLedger->write($account, $organisation, CreditLedgerKind::Lapsed, -$taken, 'lapsed/' . $grant['id'] . '/' . Uuid::v7()->toRfc4122(), $now);
            }
        }
    }

    /** @return list<array{id: string, organisation_id: string, amount: int, used: int, kept_amount: ?int, held: int}> the account's months under way, in the order sends spend them, each with what it already keeps for holds */
    private function openMonths(Uuid $account, DateTimeImmutable $now): array
    {
        return Type\vec(Type\shape(['id' => Type\string(), 'organisation_id' => Type\string(), 'amount' => Type\int(), 'used' => Type\int(), 'kept_amount' => Type\nullable(Type\int()), 'held' => Type\int()]))->coerce($this->entityManager->getConnection()->fetchAllAssociative(
            <<<'SQL'
                SELECT g.id, g.organisation_id, g.amount, g.used, g.kept_amount,
                       (SELECT COALESCE(SUM(h.credits), 0) FROM included_credit_holds h WHERE h.included_credit_grant_id = g.id)::int AS held
                FROM included_credit_grants g
                WHERE g.billing_account_id = :account AND g.lapsed_at IS NULL AND g.period_start <= :now AND g.period_end > :now
                ORDER BY g.period_end, g.id
                FOR UPDATE OF g
                SQL,
            ['account' => $account->toRfc4122(), 'now' => $now],
            ['now' => Types::DATETIME_IMMUTABLE],
        ));
    }

    /**
     * What is on its way settles from the account's months in their order, whichever organisation sent it, the earliest hold first. The months of the organisation whose plan ended keep that much for each hold (sc-222309).
     *
     * @param list<array{id: string, organisation_id: string, amount: int, used: int, kept_amount: ?int, held: int}> $months
     *
     * @return list<array{id: string, organisation_id: string, amount: int, used: int, kept_amount: ?int, held: int}> that organisation's months, `held` counting what they keep now
     */
    private function keepForHolds(Uuid $account, string $organisation, array $months, bool $underWayOnly = false): array
    {
        $holds = $this->usageMeter->creditHolds($account, $underWayOnly);
        $keeping = [];

        foreach ($months as $month) {
            $own = $month['organisation_id'] === $organisation;
            $room = $month['amount'] - $month['used'] - $month['held'];

            foreach ($holds as $place => $hold) {
                $kept = Math\minva($room, $hold['credits']);

                if ($kept <= 0) {
                    continue;
                }

                $room -= $kept;
                $holds[$place]['credits'] -= $kept;

                if ($own) {
                    $month['held'] += $kept;
                    $this->entityManager->getConnection()->executeStatement(
                        <<<'SQL'
                            INSERT INTO included_credit_holds AS held (reservation_id, included_credit_grant_id, credits)
                            VALUES (:reservation, :grant, :credits)
                            ON CONFLICT (reservation_id, included_credit_grant_id) DO UPDATE SET credits = held.credits + EXCLUDED.credits
                            SQL,
                        ['reservation' => $hold['id'], 'grant' => $month['id'], 'credits' => $kept],
                    );
                }
            }

            if ($own) {
                $keeping[] = $month;
            }
        }

        return $keeping;
    }

    private function lapse(string $grantId, DateTimeImmutable $now): void
    {
        $this->entityManager->getConnection()->transactional(function () use ($grantId, $now): void {
            $connection = $this->entityManager->getConnection();
            $account = Type\string()->coerce($connection->fetchOne('SELECT billing_account_id FROM included_credit_grants WHERE id = :id', ['id' => $grantId]));
            $balance = $this->lockAccount(Uuid::fromString($account));
            $grant = Type\shape(['organisation_id' => Type\string(), 'amount' => Type\int(), 'used' => Type\int(), 'period_end' => Type\string(), 'lapsed_at' => Type\nullable(Type\string()), 'kept_amount' => Type\nullable(Type\int()), 'held' => Type\int()])->coerce(
                $connection->fetchAssociative(
                    <<<'SQL'
                        SELECT g.organisation_id, g.amount, g.used, g.period_end, g.lapsed_at, g.kept_amount,
                               (SELECT COALESCE(SUM(h.credits), 0) FROM included_credit_holds h WHERE h.included_credit_grant_id = g.id)::int AS held
                        FROM included_credit_grants g
                        WHERE g.id = :id
                        FOR UPDATE OF g
                        SQL,
                    ['id' => $grantId],
                ),
            );

            if (null !== $grant['lapsed_at']) {
                return;
            }

            $unused = Math\maxva(0, Math\minva($grant['amount'] - $grant['used'] - $grant['held'], $balance['credit_balance'] - $balance['credits_held']));
            $keeping = $this->keepForHolds(Uuid::fromString($account), $grant['organisation_id'], [[
                'id' => $grantId,
                'organisation_id' => $grant['organisation_id'],
                'amount' => $grant['amount'] - $unused,
                'used' => $grant['used'],
                'kept_amount' => $grant['kept_amount'],
                'held' => $grant['held'],
            ]]);
            $connection->executeStatement(
                'UPDATE included_credit_grants SET lapsed_at = :now, kept_amount = 0, amount = used + :held WHERE id = :id',
                ['now' => $now, 'held' => $keeping[0]['held'] ?? 0, 'id' => $grantId],
                ['now' => Types::DATETIME_IMMUTABLE],
            );

            if ($unused > 0) {
                $this->creditLedger->write(Uuid::fromString($account), Uuid::fromString($grant['organisation_id']), CreditLedgerKind::Lapsed, -$unused, 'lapsed/' . $grantId, new DateTimeImmutable($grant['period_end'], new DateTimeZone('UTC')));
            }

            $this->logger->info('A month of included credits ended.', ['grantId' => $grantId, 'lapsed' => $unused]);
        });
    }

    /** @return array{credit_balance: int, credits_held: int} */
    private function lockAccount(Uuid $accountId): array
    {
        return Type\shape(['credit_balance' => Type\int(), 'credits_held' => Type\int()])->coerce($this->entityManager->getConnection()->fetchAssociative(
            'SELECT credit_balance, credits_held FROM billing_accounts WHERE id = :id FOR UPDATE',
            ['id' => $accountId->toRfc4122()],
        ));
    }

    private function now(): DateTimeImmutable
    {
        $now = $this->clock->now()->setTimezone(new DateTimeZone('UTC'));

        return $now->setTime((int) $now->format('G'), (int) $now->format('i'), (int) $now->format('s'));
    }
}
