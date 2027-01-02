<?php

declare(strict_types=1);

namespace App\Enum;

/** What the mail provider says became of one email. */
enum MailEventKind
{
    case Delivered;
    case HardBounce;
    case SoftBounce;
    case Complaint;
    /** The provider did not hand it over, the address being on its own suppression list. */
    case Blocked;
}
