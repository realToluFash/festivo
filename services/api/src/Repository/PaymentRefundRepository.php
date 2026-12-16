<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\BillingAccount;
use App\Entity\Invoice;
use App\Entity\PaymentRefund;
use App\Entity\User;
use App\Enum\PaymentRefundStatus;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<PaymentRefund> */
final class PaymentRefundRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PaymentRefund::class);
    }

    /** @return list<PaymentRefund> newest first */
    public function findAwaitingOn(BillingAccount $account): array
    {
        return $this->findBy(['billingAccount' => $account, 'status' => PaymentRefundStatus::Awaiting], ['askedAt' => 'DESC', 'id' => 'DESC']);
    }

    public function findInFlightOf(Invoice $invoice): ?PaymentRefund
    {
        return $this->findOneBy(['invoice' => $invoice, 'status' => [PaymentRefundStatus::Awaiting, PaymentRefundStatus::Requested]]);
    }

    public function findAskedWith(User $staff, string $key): ?PaymentRefund
    {
        return $this->findOneBy(['askedBy' => $staff, 'askKey' => $key]);
    }

    /**
     * Kept for Paddle by the cut-off and not heard of since, oldest first (sc-166197).
     *
     * @return list<PaymentRefund>
     */
    public function findUnheardBy(DateTimeImmutable $cutOff): array
    {
        /** @var list<PaymentRefund> */
        return $this->createQueryBuilder('r')
            ->andWhere('r.status = :requested')
            ->andWhere('r.adjustmentRef IS NULL')
            ->andWhere('r.requestedAt <= :cutOff')
            ->setParameter('requested', PaymentRefundStatus::Requested->value)
            ->setParameter('cutOff', $cutOff, Types::DATETIME_IMMUTABLE)
            ->orderBy('r.requestedAt', 'ASC')
            ->addOrderBy('r.id', 'ASC')
            ->getQuery()
            ->getResult();
    }

    public function isHeldByAnother(PaymentRefund $refund, string $adjustmentRef): bool
    {
        $holder = $this->findOneBy(['adjustmentRef' => $adjustmentRef]);

        return null !== $holder && !$holder->getId()->equals($refund->getId());
    }

    /**
     * What each payment shows of its refunds: the one in flight, or the last Paddle rejected or never made when it is the latest asked.
     *
     * @return array<string, PaymentRefund> by invoice id
     */
    public function findShownOn(BillingAccount $account): array
    {
        $refunds = $this->findBy(['billingAccount' => $account], ['askedAt' => 'ASC', 'id' => 'ASC']);
        $shown = [];

        foreach ($refunds as $refund) {
            $invoice = $refund->getInvoice()->getId()->toRfc4122();
            $status = $refund->getStatus();

            if ($status->inFlight() || PaymentRefundStatus::Rejected === $status || PaymentRefundStatus::Unmade === $status) {
                $shown[$invoice] = $refund;
            } else {
                unset($shown[$invoice]);
            }
        }

        return $shown;
    }
}
