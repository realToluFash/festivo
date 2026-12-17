<?php

declare(strict_types=1);

namespace App\Enum;

/** How long a contract's invoice gives the customer to pay, from the day it is issued (sc-613). */
enum PaymentTerms: string
{
    case Net15 = 'net_15';
    case Net30 = 'net_30';
    case Net45 = 'net_45';
    case Net60 = 'net_60';

    public function days(): int
    {
        return match ($this) {
            self::Net15 => 15,
            self::Net30 => 30,
            self::Net45 => 45,
            self::Net60 => 60,
        };
    }
}
