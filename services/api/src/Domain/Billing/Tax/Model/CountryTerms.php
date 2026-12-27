<?php

declare(strict_types=1);

namespace App\Domain\Billing\Tax\Model;

use App\Enum\TaxName;

/** One row of the per-country table (sc-3940). */
final readonly class CountryTerms
{
    public function __construct(
        public string $currency,
        public TaxName $taxName,
        public bool $withTax,
        public bool $taxIdOffered,
        public bool $sold,
    ) {
    }
}
