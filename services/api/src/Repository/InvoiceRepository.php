<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\BillingAccount;
use App\Entity\Invoice;
use App\Enum\InvoiceStatus;
use App\Enum\Plan;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<Invoice> */
final class InvoiceRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Invoice::class);
    }

    public function findOneOf(BillingAccount $account, Uuid $invoiceId): ?Invoice
    {
        /** @var ?Invoice */
        return $this->createQueryBuilder('i')
            ->andWhere('i.billingAccount = :account')
            ->andWhere('i.id = :invoice')
            ->andWhere('i.status IS NOT NULL')
            ->setParameter('account', $account->getId(), 'uuid')
            ->setParameter('invoice', $invoiceId, 'uuid')
            ->getQuery()
            ->getOneOrNullResult();
    }

    /**
     * Newest first, among those in `$statuses`, or every one listed when it is empty.
     *
     * @param list<InvoiceStatus> $statuses
     *
     * @return list<Invoice>
     */
    public function findPageOf(BillingAccount $account, array $statuses, int $offset, int $limit): array
    {
        $query = $this->createQueryBuilder('i')
            ->andWhere('i.billingAccount = :account')
            ->andWhere('i.status IS NOT NULL')
            ->setParameter('account', $account->getId(), 'uuid')
            ->orderBy('i.issuedAt', 'DESC')
            ->addOrderBy('i.id', 'DESC')
            ->setFirstResult($offset)
            ->setMaxResults($limit);

        if ([] !== $statuses) {
            $query->andWhere('i.status IN (:statuses)')->setParameter('statuses', $statuses);
        }

        /** @var list<Invoice> */
        return $query->getQuery()->getResult();
    }

    /** @return list<Invoice> each paid Solo or Agency payment of a subscription, oldest first */
    public function findPlanPaymentsOf(string $subscriptionRef): array
    {
        /** @var list<Invoice> */
        return $this->createQueryBuilder('i')
            ->andWhere('i.subscriptionRef = :subscription')
            ->andWhere('i.contract = false')
            ->andWhere('i.total > 0')
            ->andWhere('i.plan IN (:plans)')
            ->andWhere('i.status IN (:statuses)')
            ->setParameter('subscription', $subscriptionRef)
            ->setParameter('plans', [Plan::Solo, Plan::Agency])
            ->setParameter('statuses', [InvoiceStatus::Paid, InvoiceStatus::Refunded])
            ->orderBy('i.issuedAt', 'ASC')
            ->addOrderBy('i.id', 'ASC')
            ->getQuery()
            ->getResult();
    }

    /** Whether a payment of the subscription, not refunded, was taken at or after `$since`; a payment method saved at no charge is not one. */
    public function isPaidSince(string $subscriptionRef, DateTimeImmutable $since): bool
    {
        return 0 < (int) $this->createQueryBuilder('i')
            ->select('COUNT(i.id)')
            ->andWhere('i.subscriptionRef = :subscription')
            ->andWhere('i.contract = false')
            ->andWhere('i.status = :paid')
            ->andWhere('i.origin IS NULL OR i.origin != :methodChange')
            ->andWhere('COALESCE(i.paidAt, i.issuedAt) >= :since')
            ->setParameter('subscription', $subscriptionRef)
            ->setParameter('paid', InvoiceStatus::Paid->value)
            ->setParameter('methodChange', 'subscription_payment_method_change')
            ->setParameter('since', $since, Types::DATETIME_IMMUTABLE)
            ->getQuery()
            ->getSingleScalarResult();
    }

    public function countOrganisationsOn(BillingAccount $account): int
    {
        return (int) $this->createQueryBuilder('i')
            ->select('COUNT(DISTINCT IDENTITY(i.organisation))')
            ->andWhere('i.billingAccount = :account')
            ->andWhere('i.status IS NOT NULL')
            ->setParameter('account', $account->getId(), 'uuid')
            ->getQuery()
            ->getSingleScalarResult();
    }
}
