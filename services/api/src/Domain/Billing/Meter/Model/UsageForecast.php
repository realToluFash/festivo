<?php

declare(strict_types=1);

namespace App\Domain\Billing\Meter\Model;

use App\Enum\PriceGap;
use Psl\Iter;
use Psl\Vec;

/** What a run of uses would take, read and not reserved (sc-3946): which of them the included amount and the credits cover, in order, and the credits they take. */
final readonly class UsageForecast
{
    /**
     * @param list<bool>           $covered      one per use, in the order given; true for one with no price, which waits for no credits
     * @param array<int, PriceGap> $unpriced     the uses that cannot be sent for want of a price, by their place in the order given
     * @param array<string, int>   $formulaRates credits per SMS segment of each country the formula priced (sc-148721)
     */
    public function __construct(
        public array $covered,
        public int $credits,
        public int $creditsAfter,
        public array $unpriced = [],
        public array $formulaRates = [],
        public int $heldCredits = 0,
    ) {
    }

    /** How many the included amount and the credits pay for. */
    public function paid(): int
    {
        return Iter\count($this->covered) - $this->short() - Iter\count($this->unpriced);
    }

    /** How many wait for credits. */
    public function short(): int
    {
        return Iter\count(Vec\filter($this->covered, static fn (bool $is): bool => !$is));
    }
}
