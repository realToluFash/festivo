<?php

declare(strict_types=1);

namespace App\Enum;

enum CreditCorrectionStatus: string
{
    case Applied = 'applied';
    /** Above the catalogue's amount: no balance changes until another agent approves it. */
    case Awaiting = 'awaiting';
    case Declined = 'declined';
    case Withdrawn = 'withdrawn';
}
