<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Sms;

use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Enum\UsageKind;
use App\Enum\UsageLine;
use libphonenumber\PhoneNumberUtil;
use Throwable;

/** A text as the meter counts it (sc-3946): its parts, priced by the country of the number it goes to. */
final class SmsMeteredUse
{
    /** @param int<1, max> $parts */
    public static function of(?string $number, int $parts, UsageLine $line = UsageLine::Other): ?MeteredUse
    {
        $country = self::countryOf($number);

        return null === $country ? null : new MeteredUse(UsageKind::Sms, $parts, $country, line: $line);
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
