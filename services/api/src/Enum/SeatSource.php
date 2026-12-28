<?php

declare(strict_types=1);

namespace App\Enum;

/** Where a seat came from, in its audit entry; none for one given by hand. */
enum SeatSource: string
{
    case PastedList = 'list';
}
