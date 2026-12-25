<?php

declare(strict_types=1);

namespace App\Enum;

use BcMath\Number;

/** Where a total stands against its ceiling (sc-90, "Which state"): first match wins, compared in the minor unit, and exactly at the ceiling is Close. */
enum CeilingState: string
{
    case Over = 'over';
    case OverIfAllCome = 'over_if_all_come';
    case Close = 'close';
    case Within = 'within';
    /** Its total leaves out erased staff pay (sc-206777), so it is held against nothing. */
    case NotCompared = 'not_compared';

    public static function of(Number $confirmedMinor, Number $potentialMinor, int $ceilingMinor): self
    {
        $ceiling = new Number($ceilingMinor);

        return match (true) {
            $confirmedMinor > $ceiling => self::Over,
            $potentialMinor > $ceiling => self::OverIfAllCome,
            $potentialMinor->mul(10) >= $ceiling->mul(9) => self::Close,
            default => self::Within,
        };
    }
}
