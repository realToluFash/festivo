<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Model;

use DateTimeImmutable;

/** What the provider says it issued. */
final readonly class IssuedInvoice
{
    /**
     * @param int   $total  in the minor unit, tax included
     * @param mixed $source the provider's own record of it, read only by the provider
     */
    public function __construct(
        public string $ref,
        public int $total,
        public DateTimeImmutable $issuedAt,
        public mixed $source,
    ) {
    }
}
