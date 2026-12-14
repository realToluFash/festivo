<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund;

use App\Domain\Billing\Contract\Mail\ContractMailer;
use App\Repository\ContractCardCancelRepository;
use App\Repository\PaymentRefundRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;

/** Paddle's webhook for a refund support asked of it (sc-147456): approved records it, rejected leaves the payment refundable again, and a contract term's refund rejected is emailed to staff to make by hand (sc-170199). */
final readonly class RefundSettlements
{
    public const string NO_REASON = 'it rejected the refund after accepting the request, and its webhook gave no reason';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private PaymentRefundRepository $paymentRefundRepository,
        private ContractCardCancelRepository $contractCardCancelRepository,
        private ContractMailer $contractMailer,
    ) {
    }

    /** Inside the webhook's transaction. */
    public function settle(string $adjustmentRef, string $transactionRef, bool $refunded, DateTimeImmutable $at): void
    {
        // Waits for an ask still holding the payment, so its refund is saved before the webhook looks for it.
        // PaddleInvoices::record() takes this advisory lock before the row; taken in the same order here, the two cannot deadlock.
        $this->entityManager->getConnection()->executeQuery('SELECT pg_advisory_xact_lock(hashtext(:ref))', ['ref' => $transactionRef]);
        $this->entityManager->getConnection()->executeQuery('SELECT id FROM invoices WHERE provider_ref = :ref FOR UPDATE', ['ref' => $transactionRef]);
        $refund = $this->paymentRefundRepository->findOneBy(['adjustmentRef' => $adjustmentRef]);

        if (null === $refund || !$refund->settled($refunded, $at)) {
            return;
        }

        $cancel = $refunded || !$refund->isForTerm() ? null : $this->contractCardCancelRepository->findOneBy(['subscriptionRef' => $refund->getInvoice()->getSubscriptionRef()]);

        if (null !== $cancel) {
            $this->contractMailer->cardRefundRefused($cancel, $refund, self::NO_REASON);
        }

        $this->entityManager->flush();
    }
}
