<?php

declare(strict_types=1);

namespace App\Enum;

/** Why Twilio says a text did not arrive (sc-3946), as the plain words the host reads beside Twilio's own code. */
enum SmsFailureReason: string
{
    case NumberNotInUse = 'number_not_in_use';
    case NumberCannotReceiveTexts = 'number_cannot_receive_texts';
    case PhoneOff = 'phone_off';
    case BlockedByNetwork = 'blocked_by_network';
    case NoReasonGiven = 'no_reason_given';

    public static function fromCode(?string $code): self
    {
        return match ($code) {
            '30005' => self::NumberNotInUse,
            '30006' => self::NumberCannotReceiveTexts,
            '30003' => self::PhoneOff,
            '30007' => self::BlockedByNetwork,
            default => self::NoReasonGiven,
        };
    }
}
