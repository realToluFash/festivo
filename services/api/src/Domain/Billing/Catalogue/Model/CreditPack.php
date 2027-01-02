<?php

declare(strict_types=1);

namespace App\Domain\Billing\Catalogue\Model;

/** One pack of credits sold at a fixed price, tax included for consumers where the country shows prices with tax (sc-3932). */
final readonly class CreditPack
{
    /**
     * @param int<1, max>                $credits
     * @param array<string, int<1, max>> $prices  minor units by ISO 4217 code, every billing currency present
     */
    public function __construct(
        public int $credits,
        private array $prices,
    ) {
    }

    /** @return ?int<1, max> */
    public function price(string $currency): ?int
    {
        return $this->prices[$currency] ?? null;
    }
}
