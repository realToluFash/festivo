<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Model;

use DateTimeImmutable;

/** What the provider says it issued. */
final readonly class IssuedInvoice
{
    /** @param int $total in the minor unit, tax included */
    public function __construct(
        public string $ref,
        public int $total,
        public DateTimeImmutable $issuedAt,
    ) {
    }
}
