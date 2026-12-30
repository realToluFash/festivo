<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\Meter\Exception\BeforeTheFirstPeriod;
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

/** Each organisation's included credits a month (sc-3932): what a month left unused lapses when it ends, but never more than the account has free, so a pending send keeps what it set aside. */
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
            $promised = $this->usageMeter->spokenFor($account);
            $available = $balance['credit_balance'] - $promised;
            $open = Type\vec(Type\shape(['id' => Type\string(), 'organisation_id' => Type\string(), 'amount' => Type\int(), 'used' => Type\int()]))->coerce($connection->fetchAllAssociative(
                <<<'SQL'
                    SELECT id, organisation_id, amount, used
                    FROM included_credit_grants
                    WHERE billing_account_id = :account AND lapsed_at IS NULL AND period_start <= :now AND period_end > :now AND used < amount
                    ORDER BY period_end, id
                    FOR UPDATE
                    SQL,
                ['account' => $account->toRfc4122(), 'now' => $now],
                ['now' => Types::DATETIME_IMMUTABLE],
            ));

            foreach ($open as $grant) {
                // What is on its way settles from the account's open months in this order, whichever organisation sent it.
                $settling = Math\minva($promised, $grant['amount'] - $grant['used']);
                $promised -= $settling;
                $taken = Math\minva($grant['amount'] - Math\maxva($free, $grant['used'] + $settling), $available);

                if ($grant['organisation_id'] !== $organisation || $taken <= 0) {
                    continue;
                }

                $available -= $taken;
                $connection->executeStatement('UPDATE included_credit_grants SET amount = amount - :taken WHERE id = :id', ['taken' => $taken, 'id' => $grant['id']]);
                // The month's own end writes `lapsed/<grant>`, and a reference is written once.
                $this->creditLedger->write($account, Uuid::fromString($organisation), CreditLedgerKind::Lapsed, -$taken, 'lapsed/' . $grant['id'] . '/' . Uuid::v7()->toRfc4122(), $now);
                $this->logger->info('A plan ended before its month of included credits did.', ['grantId' => $grant['id'], 'lapsed' => $taken]);
            }

            $this->usageMeter->unfund($account);
        });
    }

    private function lapse(string $grantId, DateTimeImmutable $now): void
    {
        $this->entityManager->getConnection()->transactional(function () use ($grantId, $now): void {
            $connection = $this->entityManager->getConnection();
            $account = Type\string()->coerce($connection->fetchOne('SELECT billing_account_id FROM included_credit_grants WHERE id = :id', ['id' => $grantId]));
            $balance = $this->lockAccount(Uuid::fromString($account));
            $grant = Type\shape(['organisation_id' => Type\string(), 'amount' => Type\int(), 'used' => Type\int(), 'period_end' => Type\string(), 'lapsed_at' => Type\nullable(Type\string())])->coerce(
                $connection->fetchAssociative('SELECT organisation_id, amount, used, period_end, lapsed_at FROM included_credit_grants WHERE id = :id FOR UPDATE', ['id' => $grantId]),
            );

            if (null !== $grant['lapsed_at']) {
                return;
            }

            $unused = Math\maxva(0, Math\minva($grant['amount'] - $grant['used'], $balance['credit_balance'] - $balance['credits_held']));
            $connection->executeStatement('UPDATE included_credit_grants SET lapsed_at = :now WHERE id = :id', ['now' => $now, 'id' => $grantId], ['now' => Types::DATETIME_IMMUTABLE]);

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
