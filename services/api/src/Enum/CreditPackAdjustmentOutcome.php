<?php

declare(strict_types=1);

namespace App\Enum;

/** What an adjustment of a pack's payment did to its credits (sc-201663). */
enum CreditPackAdjustmentOutcome: string
{
    case Deducted = 'deducted';
    case Restored = 'restored';
    case Unchanged = 'unchanged';
    /** No purchase answers for its transaction. */
    case Unmatched = 'unmatched';
    /** Its amount is in another currency than the payment, or the payment has no price. */
    case Incomparable = 'incomparable';
    /** The pack's account closed, so some or all of what it covers is out of reach. */
    case AccountClosed = 'account_closed';
}
