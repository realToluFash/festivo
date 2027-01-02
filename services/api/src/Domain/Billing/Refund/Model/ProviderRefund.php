<?php

declare(strict_types=1);

namespace App\Domain\Billing\Refund\Model;

use DateTimeImmutable;

/** A refund the provider holds on a transaction, as it holds it now (sc-166197). */
final readonly class ProviderRefund
{
    /**
     * @param int   $total    in the currency's minor unit, tax included, as a refund is asked
     * @param ?bool $refunded true once the provider approved it, false once it rejected it, null while it has done neither
     */
    public function __construct(
        public string $ref,
        public int $total,
        public DateTimeImmutable $createdAt,
        public ?bool $refunded,
    ) {
    }
}
