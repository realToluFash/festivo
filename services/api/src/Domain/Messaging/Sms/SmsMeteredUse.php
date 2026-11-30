<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Sms;

use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Enum\UsageKind;
use libphonenumber\PhoneNumberUtil;
use Throwable;

/** A text as the meter counts it (sc-3946): its parts, priced by the country of the number it goes to. */
final class SmsMeteredUse
{
    /** @param int<1, max> $parts */
    public static function of(?string $number, int $parts): ?MeteredUse
    {
        try {
            $util = PhoneNumberUtil::getInstance();
            $parsed = null === $number ? null : $util->parse($number);
            $code = $parsed?->getCountryCode();
            $country = null === $parsed || null === $code ? null : ($util->getRegionCodeForNumber($parsed) ?? $util->getRegionCodeForCountryCode($code));
        } catch (Throwable) {
            $country = null;
        }

        return null === $country || 'ZZ' === $country ? null : new MeteredUse(UsageKind::Sms, $parts, $country);
    }
}
