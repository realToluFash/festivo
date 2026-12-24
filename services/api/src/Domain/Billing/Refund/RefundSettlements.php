<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund;

use App\Domain\Billing\Cancellation\CancellationShelf;
use App\Domain\Billing\Contract\Mail\ContractMailer;
use App\Entity\Invoice;
use App\Entity\PaymentAdjustment;
use App\Entity\PaymentRefund;
use App\Repository\ContractCardCancelRepository;
use App\Repository\InvoiceRepository;
use App\Repository\PaymentAdjustmentRepository;
use App\Repository\PaymentRefundRepository;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;

/** Paddle's webhook for a refund support asked of it (sc-147456): approved records it, rejected leaves the payment refundable again, and a contract term's refund rejected is emailed to staff to make by hand (sc-170199). */
final readonly class RefundSettlements
{
    public const string NO_REASON = 'it rejected the refund after accepting the request, and its webhook gave no reason';
    public const string REJECTED_UNHEARD = 'its answer to the request was lost, and it holds the refund as rejected with no reason';
    public const string NOT_HELD = 'its answer to the request was lost, and it holds no such refund';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private PaymentRefundRepository $paymentRefundRepository,
        private ContractCardCancelRepository $contractCardCancelRepository,
        private ContractMailer $contractMailer,
        private InvoiceRepository $invoiceRepository,
        private PaymentAdjustmentRepository $paymentAdjustmentRepository,
        private CancellationShelf $cancellationShelf,
    ) {
    }

    /**
     * Inside the webhook's transaction.
     *
     * @param ?int $amount what the adjustment says it returns, in the currency's minor unit
     */
    public function settle(string $adjustmentRef, string $transactionRef, bool $refunded, DateTimeImmutable $at, ?int $amount = null): void
    {
        // Waits for an ask still holding the payment, so its refund is saved before the webhook looks for it.
        // PaddleInvoices::record() takes this advisory lock before the row; taken in the same order here, the two cannot deadlock.
        $this->entityManager->getConnection()->executeQuery('SELECT pg_advisory_xact_lock(hashtext(:ref))', ['ref' => $transactionRef]);
        $this->entityManager->getConnection()->executeQuery('SELECT id FROM invoices WHERE provider_ref = :ref FOR UPDATE', ['ref' => $transactionRef]);
        $refund = $this->paymentRefundRepository->findOneBy(['adjustmentRef' => $adjustmentRef]);

        if (null === $refund) {
            $this->keepAdjustment($adjustmentRef, $transactionRef, $refunded, $at, $amount);

            return;
        }

        if (!$refund->settled($refunded, $at)) {
            return;
        }

        if (!$refunded) {
            $this->termRefundRefused($refund, self::NO_REASON);
        }

        $this->entityManager->flush();
        $this->answered($refund->getInvoice());
    }

    /** A cancellation closed as a mistake opens again when Paddle answers a refund for it (sc-202823). */
    public function answered(Invoice $invoice): void
    {
        $organisation = $invoice->getOrganisation();

        if (null !== $organisation) {
            $this->cancellationShelf->afterPaddle($organisation);
        }
    }

    /** One support did not ask for here, made in Paddle's dashboard or by Paddle itself: kept so it can be matched to a cancellation (sc-202823). */
    private function keepAdjustment(string $adjustmentRef, string $transactionRef, bool $refunded, DateTimeImmutable $at, ?int $amount): void
    {
        $invoice = $this->invoiceRepository->findOneBy(['providerRef' => $transactionRef]);

        if (null === $invoice || null === $amount) {
            return;
        }

        $kept = $this->paymentAdjustmentRepository->findOneBy(['adjustmentRef' => $adjustmentRef]);

        if (null === $kept) {
            $this->entityManager->persist(new PaymentAdjustment($invoice, $adjustmentRef, $amount, $refunded, $at));
        } else {
            $kept->setAmount($amount);
            $kept->setRefunded($refunded);
            $kept->setAnsweredAt($at);
        }

        $this->entityManager->flush();
        $this->answered($invoice);
    }

    /** Staff make a contract term's refund by hand when Paddle turns it down, however we hear of it; once per refund, by the mail's source. */
    public function termRefundRefused(PaymentRefund $refund, string $reason): void
    {
        $cancel = $refund->isForTerm() ? $this->contractCardCancelRepository->findOneBy(['subscriptionRef' => $refund->getInvoice()->getSubscriptionRef()]) : null;

        if (null !== $cancel) {
            $this->contractMailer->cardRefundRefused($cancel, $refund, $reason);
        }
    }
}
