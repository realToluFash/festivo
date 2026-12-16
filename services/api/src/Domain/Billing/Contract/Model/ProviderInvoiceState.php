<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Model;

/** What Soirely can do about an invoice of a save it did not keep (sc-121152). */
enum ProviderInvoiceState
{
    /** Not paid, so cancelling it leaves nothing due: issued, overdue, or not yet issued. */
    case Unpaid;
    case Cancelled;
    /** Only staff can refund it. */
    case Paid;
    /** A status the provider added since: left alone. */
    case Unknown;
}
