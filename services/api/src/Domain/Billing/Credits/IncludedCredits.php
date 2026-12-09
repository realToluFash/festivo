<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Domain\Billing\Meter\Exception\BeforeTheFirstPeriod;
use App\Domain\Billing\Meter\SubscriptionPeriods;
use App\Entity\Subscription;
use App\Enum\CatalogueLimit;
use App\Enum\CreditLedgerKind;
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

        try {
            $inForce = $this->subscriptionPeriods->containing($subscription, $now);
        } catch (BeforeTheFirstPeriod) {
            return false;
        }

        $amount = $inForce->terms->limit(CatalogueLimit::Credits)->allowance->amount ?? 0;
        $account = $subscription->getBillingAccount();
        $organisation = $subscription->getOrganisation();

        return $this->entityManager->getConnection()->transactional(function () use ($account, $organisation, $inForce, $amount, $now): bool {
            $this->lockAccount($account->getId());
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
