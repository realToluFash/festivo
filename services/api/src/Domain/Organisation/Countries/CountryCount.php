<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Countries;

final readonly class CountryCount
{
    public function __construct(
        public string $countryCode,
        public int $organisations,
        public int $contracts,
    ) {
    }
}
