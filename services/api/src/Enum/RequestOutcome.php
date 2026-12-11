<?php

declare(strict_types=1);

namespace App\Enum;

/** How a guest request ended (sc-105569): done, or declined with a reason. */
enum RequestOutcome: string
{
    case Done = 'done';
    case Declined = 'declined';
}
