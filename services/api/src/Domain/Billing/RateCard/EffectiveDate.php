<?php

declare(strict_types=1);

namespace App\Domain\Billing\RateCard;

use App\Domain\Billing\RateCard\Exception\RateCardRefused;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Str;

/** A card's date as staff type it, read as 00:00 UTC. */
final class EffectiveDate
{
    public static function of(string $typed): DateTimeImmutable
    {
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $typed, new DateTimeZone('UTC'));

        // PHP rolls 2027-02-30 over into March.
        if (false === $date || $date->format('Y-m-d') !== $typed) {
            throw new RateCardRefused(Str\format('"%s" is not a date written as 2027-01-01.', $typed));
        }

        return $date;
    }
}
