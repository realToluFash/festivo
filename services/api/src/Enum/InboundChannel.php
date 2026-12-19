<?php

declare(strict_types=1);

namespace App\Enum;

/** Where a guest's message to the hosts came in (sc-3976): a reply to an email, a text, a WhatsApp message, or their own page (sc-3978). */
enum InboundChannel: string
{
    case Email = 'email';
    case Texts = 'sms';
    case WhatsApp = 'whatsapp';
    case Page = 'page';

    /** The channel the notice of an answer goes on; a message from their page has none of its own (sc-3954 decides). */
    public function notice(): ?GuestChannel
    {
        return match ($this) {
            self::Email => GuestChannel::Email,
            self::Texts => GuestChannel::Texts,
            self::WhatsApp => GuestChannel::WhatsApp,
            self::Page => null,
        };
    }
}
