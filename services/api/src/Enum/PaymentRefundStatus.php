<?php

declare(strict_types=1);

namespace App\Enum;

/** Where a refund support asked of a payment stands (sc-147456). Awaiting and requested are in flight: a payment has one at most. */
enum PaymentRefundStatus: string
{
    /** Above the catalogue's USD 100: nothing is asked of Paddle until another agent approves it. */
    case Awaiting = 'awaiting';
    /** Asked of Paddle, and nothing recorded as refunded until its webhook says so. */
    case Requested = 'requested';
    case Refunded = 'refunded';
    /** Paddle accepted it when asked and rejected it later, by webhook: Refund declined, and the payment can be refunded again. */
    case Rejected = 'rejected';
    /** Another agent declined it while it awaited approval. */
    case Declined = 'declined';
    case Withdrawn = 'withdrawn';

    public function inFlight(): bool
    {
        return self::Awaiting === $this || self::Requested === $this;
    }
}
