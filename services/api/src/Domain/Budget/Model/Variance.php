<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use BcMath\Number;

/** What was spent less what was planned, in the minor unit (sc-89, sc-96): Against plan and Calibration show one overrun as one figure. */
final readonly class Variance
{
    public function __construct(
        public Number $amountMinor,
        public ?Number $percent,
    ) {
    }

    /** The percentage is of the plan, to one place; a plan of 0 has none, never an infinity. */
    public static function between(Number $plannedMinor, Number $spentMinor): self
    {
        $amount = $spentMinor->sub($plannedMinor);

        return new self($amount, 0 === $plannedMinor->compare(0) ? null : $amount->mul(100)->div($plannedMinor, 10)->round(1));
    }
}
