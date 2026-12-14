<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Exception;

use RuntimeException;
use Throwable;

/** The provider issued the invoice under `$ref`, and its answer could not be read: the invoice exists and nothing in Soirely holds it. */
final class InvoiceUnread extends RuntimeException
{
    public function __construct(
        public readonly string $ref,
        Throwable $previous,
    ) {
        parent::__construct('The provider issued invoice ' . $ref . ' and its answer could not be read.', previous: $previous);
    }
}
