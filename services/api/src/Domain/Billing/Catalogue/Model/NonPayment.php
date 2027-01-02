<?php

declare(strict_types=1);

namespace App\Domain\Billing\Catalogue\Model;

/** How long a plan's renewal that failed is retried, and then how long the organisation stays read-only before it moves to Free (sc-3937). */
final readonly class NonPayment
{
    /**
     * @param int<1, max> $retryDays    from the first failure to read-only
     * @param int<1, max> $readOnlyDays from read-only to Free
     */
    public function __construct(
        public int $retryDays,
        public int $readOnlyDays,
    ) {
    }
}
