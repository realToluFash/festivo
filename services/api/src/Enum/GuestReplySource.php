<?php

declare(strict_types=1);

namespace App\Enum;

/** Where a guest's reply was given, so the host's list can say so: their page, a host, one of the invitation email's answer links (sc-1291), or a WhatsApp invitation's or reminder's answer (sc-46343, sc-187551). */
enum GuestReplySource: string
{
    case GuestPage = 'guestPage';
    case Host = 'host';
    case EmailLink = 'emailLink';
    case WhatsAppButton = 'whatsAppButton';
    case WhatsAppLink = 'whatsAppLink';
    case WhatsAppReminderButton = 'whatsAppReminderButton';
    case WhatsAppReminderLink = 'whatsAppReminderLink';
}
