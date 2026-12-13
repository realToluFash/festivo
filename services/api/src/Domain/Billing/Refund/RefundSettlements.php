<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund;

use App\Repository\PaymentRefundRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;

/** Paddle's webhook for a refund support asked of it (sc-147456): approved records it, rejected leaves the payment refundable again. */
final readonly class RefundSettlements
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private PaymentRefundRepository $paymentRefundRepository,
    ) {
    }

    /** Inside the webhook's transaction. */
    public function settle(string $adjustmentRef, string $transactionRef, bool $refunded, DateTimeImmutable $at): void
    {
        // Waits for an ask still holding the payment, so its refund is saved before the webhook looks for it.
        $this->entityManager->getConnection()->executeQuery('SELECT id FROM invoices WHERE provider_ref = :ref FOR UPDATE', ['ref' => $transactionRef]);
        $refund = $this->paymentRefundRepository->findOneBy(['adjustmentRef' => $adjustmentRef]);

        if (null !== $refund && $refund->settled($refunded, $at)) {
            $this->entityManager->flush();
        }
    }
}
