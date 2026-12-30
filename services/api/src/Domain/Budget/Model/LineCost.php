<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Entity\BudgetLine;
use BcMath\Number;
use Psl\Iter;

/** A line priced at both ends of the range, in the event currency's minor unit; a line waiting for its price is 0 at both. An `erased` one, the staff time whose pay is gone (sc-206777), is 0 at both and never counted: no surface may write that 0. */
final readonly class LineCost
{
    public function __construct(
        public BudgetLine $line,
        public Quantity $quantity,
        public Number $confirmedMinor,
        public Number $potentialMinor,
        public bool $erased = false,
    ) {
    }

    /** @param list<self> $lines whether a figure over them leaves staff pay out */
    public static function excludesStaffPay(array $lines): bool
    {
        return Iter\any($lines, static fn (self $cost): bool => $cost->erased);
    }

    /** @param list<self> $lines whether a figure over them can be given: not when the erased staff time is all there is, which would read as free */
    public static function counts(array $lines): bool
    {
        return [] === $lines || Iter\any($lines, static fn (self $cost): bool => !$cost->erased);
    }
}
