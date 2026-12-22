<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Entity\CreditPackAdjustment;
use App\Enum\CreditPackAdjustmentAction;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** How many of a pack's credits the adjustments in force cover (sc-201663): the share of its price they returned, rounded down once over them all. */
final readonly class PackCover
{
    /** @param list<CreditPackAdjustment> $adjustments */
    public static function of(int $credits, array $adjustments): int
    {
        $comparable = Vec\filter($adjustments, static fn (CreditPackAdjustment $one): bool => $one->isComparable());
        $first = Iter\first($comparable);

        if (null === $first) {
            return 0;
        }

        // A refund of the tax alone returns none of the price, and leaves a later full refund short of the total: both sides then leave tax out.
        $beforeTax = Iter\any($comparable, static fn (CreditPackAdjustment $one): bool => $one->getTotal() > 0 && $one->getTotal() === $one->getTax());
        $price = $beforeTax ? $first->getPaidTotal() - $first->getPaidTax() : $first->getPaidTotal();

        if ($price <= 0) {
            return 0;
        }

        $sum = static function (callable $counts) use ($comparable, $beforeTax, $price): int {
            $total = 0;

            foreach ($comparable as $one) {
                if (!$counts($one)) {
                    continue;
                }

                // A full reversal after a part refund can carry only what was left to return: the whole price is back either way.
                $total += $one->isFull() && $one->getAction()->isReversal() ? $price : $one->getTotal() - ($beforeTax ? $one->getTax() : 0);
            }

            return $total;
        };
        $refunded = $sum(static fn (CreditPackAdjustment $one): bool => CreditPackAdjustmentAction::Refund === $one->getAction());
        // The provider says a reversal is undone twice, by its status and by an adjustment that names no original, in either order: the larger counts, never both.
        $standing = static fn (CreditPackAdjustmentAction $taken, CreditPackAdjustmentAction $returned): int => Math\maxva(0, $sum(static fn (CreditPackAdjustment $one): bool => $taken === $one->getAction()) - Math\maxva(
            $sum(static fn (CreditPackAdjustment $one): bool => $returned === $one->getAction()),
            $sum(static fn (CreditPackAdjustment $one): bool => $taken === $one->getAction() && $one->isReversed()),
        ));
        // A warning and the chargeback it warned of are one dispute.
        $reversed = Math\maxva(
            $standing(CreditPackAdjustmentAction::Chargeback, CreditPackAdjustmentAction::ChargebackReverse),
            $standing(CreditPackAdjustmentAction::ChargebackWarning, CreditPackAdjustmentAction::ChargebackWarningReverse),
        );

        // Nothing the provider sends says whether a part refund and a part reversal are the same money, so they count as it: the larger, never the sum.
        return Math\div($credits * Math\minva($price, Math\maxva($refunded, $reversed)), $price);
    }
}
