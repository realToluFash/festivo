<?php

declare(strict_types=1);

namespace App\Enum;

/** Best way to reach them, in the order New enquiry offers them (sc-31226). */
enum EnquiryReach: string
{
    case PhoneCall = 'phone_call';
    case WhatsApp = 'whatsapp';
    case TextMessage = 'text_message';
    case Email = 'email';
}
