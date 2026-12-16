<?php

declare(strict_types=1);

namespace App\Enum;

/** How they found you, in the order New enquiry offers them (sc-31226). */
enum EnquirySource: string
{
    case PhoneCall = 'phone_call';
    case WhatsApp = 'whatsapp';
    case Instagram = 'instagram';
    case Referral = 'referral';
    case Website = 'website';
    case EventOrFair = 'event_or_fair';
    case Other = 'other';
}
