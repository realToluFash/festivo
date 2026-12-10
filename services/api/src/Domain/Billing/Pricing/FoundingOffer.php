<?php

declare(strict_types=1);

namespace App\Domain\Billing\Pricing;

use App\Domain\Billing\Catalogue\Model\Price;
use DateTimeImmutable;
use Psl\Iter;
use Psl\Math;

/** The owner's founding offer (sc-127912, #131616): Enterprise at 40% off, on a contract of up to 12 months starting on or before 31 Mar 2027, in the launch countries. Staff record it on the contract; nothing here discounts anything. */
final readonly class FoundingOffer
{
    public const array COUNTRIES = ['GB', 'NG'];
    public const int DISCOUNT_BASIS_POINTS = 4000;
    public const int MONTHS = 12;
    public const string LAST_START = '2027-03-31';

    public static function shows(string $countryCode, DateTimeImmutable $now): bool
    {
        return Iter\contains(self::COUNTRIES, $countryCode)
            && $now < new DateTimeImmutable(self::LAST_START . 'T00:00:00Z')->modify('+1 day');
    }

    /** The price less the discount, to the minor unit, in the same form as the price it is worked from. */
    public static function priceFrom(Price $price): Price
    {
        $kept = static fn (int $amount): int => Math\maxva(0, (int) Math\round($amount * (10000 - self::DISCOUNT_BASIS_POINTS) / 10000));

        return new Price($kept($price->monthly), $kept($price->yearly));
    }
}
