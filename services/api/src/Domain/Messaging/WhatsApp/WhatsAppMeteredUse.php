<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Enum\UsageKind;
use App\Enum\UsageLine;
use App\Enum\WhatsAppCategory;

/** A WhatsApp message as the meter counts it (sc-110578): one, priced by the country of the number and the category, never one credit per message. */
final class WhatsAppMeteredUse
{
    public static function of(?string $number, WhatsAppCategory $category, UsageLine $line = UsageLine::Other): ?MeteredUse
    {
        $country = SmsMeteredUse::countryOf($number);

        return null === $country ? null : new MeteredUse(UsageKind::WhatsApp, 1, $country, $category, line: $line);
    }
}
