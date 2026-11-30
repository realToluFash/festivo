<?php

declare(strict_types=1);

namespace App\Enum;

/** What a guest asked a server for at a table (sc-4023), and Change a plate, which changes one guest's dish for one course when it is done (sc-105404). */
enum RequestKind: string
{
    case Table = 'table';
    case Plate = 'plate';
    case Moment = 'moment';
    case Other = 'other';
}
