<?php

declare(strict_types=1);

namespace App\Enum;

/** The four statuses an invoice is listed under, each from the provider's own (sc-3940); any other is not listed. */
enum InvoiceStatus: string
{
    case Due = 'due';
    case Failed = 'failed';
    case Paid = 'paid';
    case Refunded = 'refunded';
}
