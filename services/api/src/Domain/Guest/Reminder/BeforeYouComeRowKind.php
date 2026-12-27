<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

enum BeforeYouComeRowKind
{
    case Heading;
    case Text;
    case Quiet;
    case Item;
    case Link;
    case Button;
    case StrongButton;
}
