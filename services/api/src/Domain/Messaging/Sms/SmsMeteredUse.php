<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Sms;

use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Enum\UsageKind;
use App\Enum\UsageLine;
use libphonenumber\PhoneNumberUtil;
use Psl\Type;
use Throwable;

/** A text as the meter counts it (sc-3946): its parts, priced by the country of the number it goes to. */
final class SmsMeteredUse
{
    private const string CHECKED_RATES = 'checkedRates';

    /**
     * @param int<1, max>        $parts
     * @param array<string, int> $checkedRates credits per segment its host's check showed, by country (sc-148721)
     */
    public static function of(?string $number, int $parts, UsageLine $line = UsageLine::Other, array $checkedRates = []): ?MeteredUse
    {
        $country = self::countryOf($number);

        return null === $country ? null : new MeteredUse(UsageKind::Sms, $parts, $country, checkedCreditsPerUnit: $checkedRates[$country] ?? null, line: $line);
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return array<string, int> the rates `payload()` put there
     */
    public static function checkedRates(array $payload): array
    {
        return Type\dict(Type\string(), Type\int())->coerce($payload[self::CHECKED_RATES] ?? []);
    }

    /**
     * @param array<string, int> $rates
     *
     * @return array<string, array<string, int>> what a scheduled notification's payload carries for its texts to be held at them
     */
    public static function payload(array $rates): array
    {
        return [] === $rates ? [] : [self::CHECKED_RATES => $rates];
    }

    /** ISO 3166-1 alpha-2 of the number, which prices a text and a WhatsApp message; null when it names none. */
    public static function countryOf(?string $number): ?string
    {
        try {
            $util = PhoneNumberUtil::getInstance();
            $parsed = null === $number ? null : $util->parse($number);
            $code = $parsed?->getCountryCode();
            $country = null === $parsed || null === $code ? null : ($util->getRegionCodeForNumber($parsed) ?? $util->getRegionCodeForCountryCode($code));
        } catch (Throwable) {
            $country = null;
        }

        return null === $country || 'ZZ' === $country ? null : $country;
    }
}
