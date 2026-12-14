<?php

declare(strict_types=1);

namespace App\Enum;

/** What a member of Soirely's staff may do for a customer, each granted on its own (epic 39). */
enum SupportPermission: string
{
    case Billing = 'billing';
}
