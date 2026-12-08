<?php

declare(strict_types=1);

namespace App\Enum;

/** Where one text of a person's own link stands (sc-77904): Queued until Twilio reports it sent, or until it ends some other way. TooLate is a briefing text whose event finished before it could go (sc-95657). */
enum StaffLinkTextState: string
{
    case Queued = 'queued';
    case Sent = 'sent';
    case NotDelivered = 'not_delivered';
    case Withdrawn = 'withdrawn';
    case NotSent = 'not_sent';
    case TooLate = 'too_late';
}
