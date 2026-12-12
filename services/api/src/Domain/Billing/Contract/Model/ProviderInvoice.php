<?php

declare(strict_types=1);

namespace App\Domain\Billing\Contract\Model;

/** An invoice as the provider holds it now, with the contract id its save sent (sc-121152). */
final readonly class ProviderInvoice
{
    /**
     * @param ?string $contractId null for a transaction that is not a contract's: a subscription's, a credit pack's
     * @param string  $status     the provider's own word for it, for a log line
     */
    public function __construct(
        public string $ref,
        public ?string $contractId,
        public ProviderInvoiceState $state,
        public string $status,
    ) {
    }
}
