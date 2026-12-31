<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Exception;

use RuntimeException;
use Throwable;

/** The save failed in Soirely after the provider issued the invoice, and the provider has cancelled it: nothing was saved and nothing is due (sc-121133). */
final class InvoiceCancelled extends RuntimeException
{
    public function __construct(
        public readonly string $ref,
        Throwable $previous,
    ) {
        parent::__construct('The contract was not saved, so its invoice ' . $ref . ' was cancelled.', previous: $previous);
    }
}
