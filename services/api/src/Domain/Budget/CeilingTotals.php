<?php

declare(strict_types=1);

namespace App\Domain\Budget;

use App\Domain\Budget\Model\CeilingCrossing;
use App\Domain\Budget\Model\LineCost;
use App\Entity\BudgetCeiling;
use App\Enum\CostCategory;
use BcMath\Number;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** The totals a ceiling is held against (sc-90): the whole range, or one category's share of it. */
final readonly class CeilingTotals
{
    /** @return array{Number, Number} confirmed and potential, in the minor unit */
    public static function of(BudgetRange $range, ?CostCategory $category): array
    {
        if (null === $category) {
            return [$range->confirmedMinor, $range->potentialMinor];
        }

        $costs = Vec\filter($range->lines, static fn (LineCost $cost): bool => $cost->line->getCategory() === $category);

        return [
            Iter\reduce($costs, static fn (Number $total, LineCost $cost): Number => $total->add($cost->confirmedMinor), new Number(0)),
            Iter\reduce($costs, static fn (Number $total, LineCost $cost): Number => $total->add($cost->potentialMinor), new Number(0)),
        ];
    }

    /** Whether it can be held at all: not once staff pay it covered was erased (sc-206777), when a smaller total could read as within it. */
    public static function comparable(BudgetRange $range, ?CostCategory $category): bool
    {
        return !LineCost::excludesStaffPay(Vec\filter($range->lines, static fn (LineCost $cost): bool => null === $category || $cost->line->getCategory() === $category));
    }

    /**
     * The first ceiling a change raises a total above, the whole event's before a category's, and settled before if all come: the rate-edit warning's rule (sc-90, "Decided, 18 Oct"). A change that lowers a total says nothing, even while it is still over.
     *
     * @param list<BudgetCeiling> $ceilings
     */
    public static function crossed(BudgetRange $now, BudgetRange $then, array $ceilings): ?CeilingCrossing
    {
        $ordered = Vec\sort($ceilings, static fn (BudgetCeiling $a, BudgetCeiling $b): int => self::rank($a) <=> self::rank($b));

        foreach ($ordered as $ceiling) {
            if (!self::comparable($now, $ceiling->getCategory())) {
                continue;
            }

            $limit = new Number($ceiling->getAmountMinor());
            [$confirmedNow, $potentialNow] = self::of($now, $ceiling->getCategory());
            [$confirmedThen, $potentialThen] = self::of($then, $ceiling->getCategory());

            if ($confirmedThen > $confirmedNow && $confirmedThen > $limit) {
                return new CeilingCrossing($ceiling->getCategory(), true, $confirmedThen, $ceiling->getAmountMinor());
            }

            if ($potentialThen > $potentialNow && $potentialThen > $limit) {
                return new CeilingCrossing($ceiling->getCategory(), false, $potentialThen, $ceiling->getAmountMinor());
            }
        }

        return null;
    }

    private static function rank(BudgetCeiling $ceiling): int
    {
        $category = $ceiling->getCategory();

        $order = Dict\flip(Vec\map(CostCategory::cases(), static fn (CostCategory $one): string => $one->value));

        return null === $category ? -1 : $order[$category->value];
    }
}
