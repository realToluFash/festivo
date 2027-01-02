<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

enum BeforeYouComeBlockStyle
{
    case Line;
    case Block;
    case Owes;
    case Foot;
}
