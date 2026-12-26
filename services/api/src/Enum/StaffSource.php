<?php

declare(strict_types=1);

namespace App\Enum;

/** How a person reached an event's roster, kept on their audit entry so the share added by paste (sc-209812) can be counted. */
enum StaffSource: string
{
    case Typed = 'typed';
    case Pasted = 'pasted';
}
