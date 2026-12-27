<?php

declare(strict_types=1);

namespace App\Enum;

enum InvoiceStatus: string
{
    case Due = 'due';
    case Failed = 'failed';
    case Paid = 'paid';
    case Refunded = 'refunded';
    case Cancelled = 'cancelled';
}
