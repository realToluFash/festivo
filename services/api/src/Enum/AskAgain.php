<?php

declare(strict_types=1);

namespace App\Enum;

/** What a Not sure yet guest chose on their page for being asked again (sc-1363): a day, never, or a day the host's new dates ruled out, which leaves them to sc-3974's own ask. */
enum AskAgain: string
{
    case On = 'on';
    case Never = 'never';
    case TooLate = 'tooLate';
}
