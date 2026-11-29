<?php

declare(strict_types=1);

namespace App\Enum;

/** What a guest asked a server for at a table (sc-4023). Change a plate joins them with sc-105404. */
enum RequestKind: string
{
    case Table = 'table';
    case Moment = 'moment';
    case Other = 'other';
}
