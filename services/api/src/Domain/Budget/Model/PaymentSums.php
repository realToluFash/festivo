<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Entity\ScheduledPayment;

/** One quote's schedule summed as sc-88 gives it: a cancelled payment counts in nothing but `cancelled`, a paid one at what was paid, and an unpaid one is outstanding at its amount. */
final readonly class PaymentSums
{
    public function __construct(
        public int $scheduledMinor,
        public int $paidMinor,
        public int $outstandingMinor,
        public int $cancelledMinor,
        public int $paidCount,
        public int $outstandingCount,
    ) {
    }

    /** @param list<ScheduledPayment> $payments */
    public static function of(array $payments): self
    {
        $scheduled = 0;
        $paid = 0;
        $outstanding = 0;
        $cancelled = 0;
        $paidCount = 0;
        $outstandingCount = 0;

        foreach ($payments as $payment) {
            if ($payment->isCancelled()) {
                $cancelled += $payment->getAmountMinor();

                continue;
            }

            $scheduled += $payment->isAddedAsPaid() ? $payment->getPaidAmountMinor() ?? 0 : $payment->getAmountMinor();

            if ($payment->isPaid()) {
                $paid += $payment->getPaidAmountMinor() ?? 0;
                ++$paidCount;

                continue;
            }

            $outstanding += $payment->getAmountMinor();
            ++$outstandingCount;
        }

        return new self($scheduled, $paid, $outstanding, $cancelled, $paidCount, $outstandingCount);
    }
}
