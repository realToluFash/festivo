<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Enum\CostCategory;
use BcMath\Number;

/** What a current quote cost (sc-31468, Decided 7 Nov): the larger of its quoted amount and its paid + outstanding, against its lines' settled planned Cost. */
final readonly class QuoteCost
{
    public function __construct(
        public PlanQuote $quote,
        public ?CostCategory $category,
    ) {
    }

    public function quotedMinor(): Number
    {
        return $this->quote->figures->committedMinor;
    }

    public function scheduledMinor(): Number
    {
        return $this->quote->figures->paidMinor->add($this->quote->figures->outstandingMinor);
    }

    public function costMinor(): Number
    {
        return 0 < $this->scheduledMinor()->compare($this->quotedMinor()) ? $this->scheduledMinor() : $this->quotedMinor();
    }

    /** Counted at its quoted amount because what is paid and still owed falls short of it. */
    public function countedAtQuote(): bool
    {
        return 0 > $this->scheduledMinor()->compare($this->quotedMinor());
    }

    /** What it cost less its lines' planned Cost, a line not priced yet counting as 0: what it moves Margin after payments by. */
    public function overPlanMinor(): Number
    {
        return $this->costMinor()->sub($this->quote->figures->plannedMinor);
    }

    /** What it took out of the margin (above 0) or added to it (below 0); a quote over no line took all it cost, and one over a line not priced yet has none, never 0 (Decided 7 Dec). */
    public function differenceMinor(): ?Number
    {
        return 0 < $this->quote->figures->notPriced ? null : $this->overPlanMinor();
    }
}
