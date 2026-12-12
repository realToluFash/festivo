<?php

declare(strict_types=1);

namespace App\Enum;

/** Why a use has no price (sc-148721). */
enum PriceGap
{
    /** The provider publishes no price for the country: no text can be sent there. */
    case NonePublished;
    /** No price was ever read for it and none can be read now, or no WhatsApp rate card is in force (sc-149052). */
    case Unread;

    public function notSent(): DeliveryNotSentReason
    {
        return match ($this) {
            self::NonePublished => DeliveryNotSentReason::NoCountryPrice,
            self::Unread => DeliveryNotSentReason::NoReasonGiven,
        };
    }
}
