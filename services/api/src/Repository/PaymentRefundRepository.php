<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\BillingAccount;
use App\Entity\Invoice;
use App\Entity\PaymentRefund;
use App\Enum\PaymentRefundStatus;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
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

    /**
     * What each payment shows of its refunds: the one in flight, or the last Paddle rejected when it is the latest asked.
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

            if ($status->inFlight() || PaymentRefundStatus::Rejected === $status) {
                $shown[$invoice] = $refund;
            } else {
                unset($shown[$invoice]);
            }
        }

        return $shown;
    }
}
