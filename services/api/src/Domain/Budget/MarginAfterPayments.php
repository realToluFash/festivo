<?php

declare(strict_types=1);

namespace App\Domain\Budget;

use App\Domain\Budget\Model\MarginFigures;
use App\Domain\Budget\Model\PlanCategory;
use App\Domain\Budget\Model\PlanQuote;
use App\Domain\Budget\Model\QuoteCost;
use BcMath\Number;
use Psl\Iter;
use Psl\Vec;

/**
 * The margin against what the vendors actually cost (sc-31468): sc-92's margin at each end less the sum of the quotes' differences, each taken at the settled end and the same at both (Decided 19 Nov), so both ends move by the same amount. Absent until a payment on the event is marked paid.
 */
final readonly class MarginAfterPayments
{
    /** @param list<QuoteCost> $quotes in sc-89's grouping: by category in sc-82's order, then the quotes across categories or over no line */
    public function __construct(
        public MarginFigures $figures,
        public array $quotes,
    ) {
    }

    public static function of(BudgetMargin $margin, AgainstPlan $plan): ?self
    {
        if (0 === $plan->event->paidPayments) {
            return null;
        }

        $quotes = [
            ...Vec\flat_map($plan->categories, static fn (PlanCategory $category): array => Vec\map($category->quotes, static fn (PlanQuote $quote): QuoteCost => new QuoteCost($quote, $category->category))),
            ...Vec\map($plan->across, static fn (PlanQuote $quote): QuoteCost => new QuoteCost($quote, null)),
        ];
        $over = Iter\reduce($quotes, static fn (Number $sum, QuoteCost $quote): Number => $sum->add($quote->differenceMinor()), new Number(0));
        $total = $margin->total;

        return new self(
            new MarginFigures($total->clientConfirmedMinor, $total->clientPotentialMinor, $total->costConfirmedMinor->add($over), $total->costPotentialMinor->add($over)),
            $quotes,
        );
    }
}
