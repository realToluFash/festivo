<?php

declare(strict_types=1);

namespace App\Enum;

/** Why a due delivery is waiting on purpose, so the alert does not count it as stuck. */
enum NotificationHold: string
{
    case Paused = 'paused';
    /** A text the credits do not cover yet: it goes in the order it was added once they return (sc-3946). */
    case Credits = 'credits';
    case Deleted = 'deleted';
    /** Kept past the morning so a member's new time zone can find the held push, and the alert counts it as waiting from then; the unread check runs on every push regardless (sc-20494). */
    case QuietHours = 'quiet_hours';
    /** Waiting when Soirely stopped its organisation's messages (sc-156159): cancelled, even if they go again first. */
    case MessagesStopped = 'messages_stopped';
}
