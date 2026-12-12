<?php

declare(strict_types=1);

namespace App\Enum;

/** What a paid message was for, fixed when it is metered (sc-134121): Usage this period splits the SMS and WhatsApp rows by it, in this order. */
enum UsageLine: string
{
    case Guests = 'guests';
    case Reminders = 'reminders';
    case Cues = 'cues';
    case StaffLink = 'staff_link';
    case Briefing = 'briefing';
    case Other = 'other';
}
