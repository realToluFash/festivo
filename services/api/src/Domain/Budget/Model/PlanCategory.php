<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Enum\CostCategory;
use Psl\Vec;

/** One of sc-82's categories (sc-89): its lines under no quote, and each quote whose lines are all in it, with those lines. */
final readonly class PlanCategory
{
    /**
     * @param list<PlanQuote> $quotes
     * @param list<LineCost>  $lines  under no quote
     */
    public function __construct(
        public CostCategory $category,
        public array $quotes,
        public array $lines,
    ) {
    }

    public function figures(): PlanFigures
    {
        return PlanFigures::sum([...Vec\map($this->quotes, static fn (PlanQuote $quote): PlanFigures => $quote->figures), PlanFigures::planned($this->lines)]);
    }
}
