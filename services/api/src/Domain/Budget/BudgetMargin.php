<?php

declare(strict_types=1);

namespace App\Domain\Budget;

use App\Domain\Budget\Model\LineCharge;
use App\Domain\Budget\Model\LineCost;
use App\Domain\Budget\Model\MarginFigures;
use App\Entity\BudgetMarkup;
use App\Entity\BudgetTemplateMarkup;
use App\Enum\ChargeSource;
use App\Enum\CostCategory;
use BcMath\Number;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use RoundingMode;

/** Client price = cost × (1 + markup), half away from zero per line (sc-92); a share is of summed totals, never an average of the lines'. */
final readonly class BudgetMargin
{
    private const int TENTHS_IN_WHOLE = 1000;

    /**
     * @param list<LineCharge>             $lines
     * @param array<string, MarginFigures> $categories by CostCategory value, only those with a line
     */
    public function __construct(
        public MarginFigures $total,
        public array $categories,
        public array $lines,
    ) {
    }

    /** @param list<BudgetMarkup> $markups */
    public static function of(BudgetRange $range, array $markups): self
    {
        $tenths = self::markups(...$markups);
        $lines = Vec\map($range->lines, static fn (LineCost $cost): LineCharge => self::charge($cost, $tenths));
        $categories = [];

        foreach (CostCategory::cases() as $category) {
            $in = Vec\filter($lines, static fn (LineCharge $line): bool => $line->cost->line->getCategory() === $category);

            if ([] !== $in) {
                $categories[$category->value] = self::sum($in);
            }
        }

        return new self(self::sum($lines), $categories, $lines);
    }

    /** @return array<string, int> each markup's tenths by its category's value, the event's under '' */
    public static function markups(BudgetMarkup|BudgetTemplateMarkup ...$markups): array
    {
        return Dict\from_entries(Vec\map(
            $markups,
            static fn (BudgetMarkup|BudgetTemplateMarkup $markup): array => [$markup->getCategory()->value ?? '', $markup->getMarkupTenths()],
        ));
    }

    /**
     * Where a line's charge comes from: a client price of its own, then its own markup, its category's, the event's.
     *
     * @param array<string, int> $markups as `markups` gives them
     *
     * @return array{0: ChargeSource, 1: ?int} the source, and the markup in tenths, null for a price of its own
     */
    public static function sourceOf(?int $clientPriceMinor, ?int $ownTenths, CostCategory $category, array $markups): array
    {
        return match (true) {
            null !== $clientPriceMinor => [ChargeSource::Price, null],
            null !== $ownTenths => [ChargeSource::Line, $ownTenths],
            isset($markups[$category->value]) => [ChargeSource::Category, $markups[$category->value]],
            isset($markups['']) => [ChargeSource::Event, $markups['']],
            default => [ChargeSource::None, 0],
        };
    }

    public static function markedUp(int|Number $minor, int $tenths): Number
    {
        return ($minor instanceof Number ? $minor : new Number($minor))->mul(self::TENTHS_IN_WHOLE + $tenths)->div(self::TENTHS_IN_WHOLE, 3)->round(0, RoundingMode::HalfAwayFromZero);
    }

    /** @param array<string, int> $markups */
    private static function charge(LineCost $cost, array $markups): LineCharge
    {
        $price = $cost->line->getClientPriceMinor();
        [$source, $tenths] = self::sourceOf($price, $cost->line->getMarkupTenths(), $cost->line->getCategory(), $markups);

        if ($cost->erased) {
            return new LineCharge($cost, MarginFigures::none(), ChargeSource::None, null);
        }

        if (null !== $price) {
            return new LineCharge($cost, new MarginFigures(new Number($price), new Number($price), $cost->confirmedMinor, $cost->potentialMinor), $source, null);
        }

        $tenths ??= 0;

        return new LineCharge(
            $cost,
            new MarginFigures(self::markedUp($cost->confirmedMinor, $tenths), self::markedUp($cost->potentialMinor, $tenths), $cost->confirmedMinor, $cost->potentialMinor),
            $source,
            $tenths,
        );
    }

    /** @param list<LineCharge> $lines */
    private static function sum(array $lines): MarginFigures
    {
        return Iter\reduce($lines, static fn (MarginFigures $sum, LineCharge $line): MarginFigures => $sum->plus($line->figures), MarginFigures::none());
    }
}
