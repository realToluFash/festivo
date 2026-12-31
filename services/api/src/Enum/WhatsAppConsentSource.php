<?php

declare(strict_types=1);

namespace App\Enum;

/** Where a guest's agreement to an organisation's WhatsApp was given (sc-3950). */
enum WhatsAppConsentSource: string
{
    /** The tick on the guest page's Check and send, recorded when Send my answer goes. */
    case CheckAndSend = 'checkAndSend';
    /** The WhatsApp switch on Your messages. */
    case YourMessages = 'yourMessages';
    /** A host recorded what the guest told them. */
    case Host = 'host';

    public function isTheGuests(): bool
    {
        return self::Host !== $this;
    }
}
