<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Entity\VendorEngagement;
use App\Enum\CostCategory;
use BcMath\Number;
use Psl\Iter;
use Psl\Vec;

/** A vendor's current quote against the lines it covers (sc-89): its figures are never split across those lines (sc-96, 18 Oct). */
final readonly class PlanQuote
{
    /**
     * @param list<LineCost>     $lines
     * @param list<CostCategory> $categories in sc-82's order
     */
    public function __construct(
        public VendorEngagement $engagement,
        public PlanFigures $figures,
        public array $lines,
        public array $categories,
    ) {
    }

    /** @param list<LineCost> $lines */
    public static function of(VendorEngagement $engagement, int $committedMinor, PaymentSums $sums, array $lines): self
    {
        $planned = PlanFigures::planned($lines);
        $in = Vec\map($lines, static fn (LineCost $cost): CostCategory => $cost->line->getCategory());

        return new self(
            $engagement,
            new PlanFigures($planned->plannedMinor, new Number($committedMinor), new Number($sums->paidMinor), new Number($sums->outstandingMinor), $planned->notPriced, $sums->paidCount, $sums->outstandingCount),
            $lines,
            Vec\filter(CostCategory::cases(), static fn (CostCategory $category): bool => Iter\contains($in, $category)),
        );
    }

    public function coversNoLine(): bool
    {
        return [] === $this->lines;
    }

    /** Committed less planned, only where the quote covers a line and every one is priced: otherwise there is none, never 0 (pm, 31 Oct). */
    public function varianceMinor(): ?Number
    {
        return $this->coversNoLine() || 0 < $this->figures->notPriced ? null : $this->figures->committedMinor->sub($this->figures->plannedMinor);
    }

    /** The variance as a percentage of the plan, to one place; a plan of 0 has none, never an infinity. */
    public function variancePercent(): ?Number
    {
        $variance = $this->varianceMinor();

        if (null === $variance || 0 === $this->figures->plannedMinor->compare(0)) {
            return null;
        }

        return $variance->mul(100)->div($this->figures->plannedMinor, 10)->round(1);
    }
}
