<?php

declare(strict_types=1);

namespace App\Enum;

/** Which way an organisation's subscription moves between billing accounts at its renewal (sc-3944). */
enum BillingAccountMoveKind: string
{
    case Join = 'join';
    case Leave = 'leave';
}
