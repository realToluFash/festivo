<?php

declare(strict_types=1);

namespace App\Enum;

/** Where a contract's invoice stands, as the provider's webhooks say; Soirely never records a payment by hand (sc-613). */
enum ContractInvoiceStatus: string
{
    case Due = 'due';
    case Paid = 'paid';
    case PastDue = 'past_due';
}
