<?php

declare(strict_types=1);

namespace App\Enum;

/** What a use was for, fixed when it is metered: Usage this period splits the SMS and WhatsApp rows by the message lines, in this order (sc-134121). */
enum UsageLine: string
{
    case Guests = 'guests';
    case Reminders = 'reminders';
    case Cues = 'cues';
    case StaffLink = 'staff_link';
    case Briefing = 'briefing';
    case Other = 'other';
    /** An `ai_request` that read a floor plan (sc-3996): charged as any draft, and told apart to measure its cost and discards. */
    case FloorPlan = 'floor_plan';

    public function isMessage(): bool
    {
        return self::FloorPlan !== $this;
    }
}
