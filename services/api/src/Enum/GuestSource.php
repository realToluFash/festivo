<?php

declare(strict_types=1);

namespace App\Enum;

/** How a guest reached the list, kept on their audit entry so the share picked from a phone's contacts (sc-7579) or a spreadsheet (sc-3781) can be counted. */
enum GuestSource: string
{
    case Typed = 'typed';
    case Contacts = 'contacts';
    case Pasted = 'pasted';
    case Spreadsheet = 'spreadsheet';
}
