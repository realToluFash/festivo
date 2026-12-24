<?php

declare(strict_types=1);

namespace App\Domain\Billing\Credits;

use App\Domain\Billing\Credits\Model\PackCoverage;
use App\Entity\CreditPackAdjustment;
use App\Enum\CreditPackAdjustmentAction;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** How many of a pack's credits the adjustments in force cover (sc-201663): the share of its price they returned, rounded down once over them all. */
final readonly class PackCover
{
    /** @param list<CreditPackAdjustment> $adjustments */
    public static function of(int $credits, array $adjustments): PackCoverage
    {
        $comparable = Vec\filter($adjustments, static fn (CreditPackAdjustment $one): bool => $one->isComparable());
        $first = Iter\first($comparable);

        if (null === $first) {
            return new PackCoverage(0, false);
        }

        // A refund of the tax alone returns none of the price, and leaves a later full refund short of the total: both sides then leave tax out.
        $beforeTax = Iter\any($comparable, static fn (CreditPackAdjustment $one): bool => $one->getTotal() > 0 && $one->getTotal() === $one->getTax());
        $price = $beforeTax ? $first->getPaidTotal() - $first->getPaidTax() : $first->getPaidTotal();

        if ($price <= 0) {
            return new PackCoverage(0, false);
        }

        $sum = static function (callable $counts) use ($comparable, $beforeTax): int {
            $total = 0;

            foreach ($comparable as $one) {
                if (!$counts($one)) {
                    continue;
                }

                $total += $one->getTotal() - ($beforeTax ? $one->getTax() : 0);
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

        $overlapping = Math\minva($price, Math\maxva($refunded, $reversed));
        $separate = Math\minva($price, $refunded + $reversed);
        $apart = self::areApart($comparable);

        return new PackCoverage(
            Math\div($credits * ($apart ? $separate : $overlapping), $price),
            !$apart && $overlapping !== $separate,
        );
    }

    /**
     * Whether the refunds and the reversals return different lines of the payment, the only record the provider keeps of which part each covers. Its total after them all can count the same money twice.
     *
     * @param list<CreditPackAdjustment> $adjustments
     */
    private static function areApart(array $adjustments): bool
    {
        $refunds = Vec\filter($adjustments, static fn (CreditPackAdjustment $one): bool => CreditPackAdjustmentAction::Refund === $one->getAction());
        $reversals = Vec\filter($adjustments, static fn (CreditPackAdjustment $one): bool => $one->getAction()->isReversal() && !$one->isReversed());

        if (Iter\any([...$refunds, ...$reversals], static fn (CreditPackAdjustment $one): bool => [] === $one->getLineRefs())) {
            return false;
        }

        $refunded = Vec\flat_map($refunds, static fn (CreditPackAdjustment $one): array => $one->getLineRefs());

        return !Iter\any($reversals, static fn (CreditPackAdjustment $one): bool => Iter\any($one->getLineRefs(), static fn (string $line): bool => Iter\contains($refunded, $line)));
    }
}
