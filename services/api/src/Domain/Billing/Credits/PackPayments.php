<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Entity\CreditPackPurchase;
use App\Enum\CreditLedgerKind;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Log\LoggerInterface;

/** The provider's word on a pack (sc-3932), from its webhook and never from the browser. */
final readonly class PackPayments
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private CreditLedger $creditLedger,
        private HeldForCredits $heldForCredits,
        private PackAdjustments $packAdjustments,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * The provider's "credit pack paid": the count Soirely wrote at checkout, as one bought line however often it is delivered, and the account's held messages are tried at once.
     *
     * @return bool whether credits were added now
     */
    public function paid(string $transactionId, DateTimeImmutable $at): bool
    {
        $this->packAdjustments->lock($transactionId);
        $purchase = $this->entityManager->find(CreditPackPurchase::class, $transactionId);

        if (null === $purchase) {
            $this->logger->error('A credit pack was paid on a transaction Soirely never opened.', ['transactionId' => $transactionId]);

            return false;
        }

        $purchase->paid($at);
        $accountId = $purchase->getBillingAccount()->getId();
        $added = $this->creditLedger->write($accountId, $purchase->getOrganisation()->getId(), CreditLedgerKind::Bought, $purchase->getCredits(), 'bought/' . $transactionId, $at);
        $this->entityManager->flush();
        // Refunded or reversed before it was recorded as paid.
        $this->packAdjustments->settle($purchase);

        if ($added) {
            $this->heldForCredits->release($accountId);
        }

        return $added;
    }

    public function failed(string $transactionId, DateTimeImmutable $at): void
    {
        $this->entityManager->find(CreditPackPurchase::class, $transactionId)?->failed($at);
        $this->entityManager->flush();
    }
}
