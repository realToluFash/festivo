<?php

declare(strict_types=1);

namespace App\Domain\Billing\Model;

final readonly class CreditLinePage
{
    /** @param list<CreditLine> $lines */
    public function __construct(
        public array $lines,
        public ?CreditLinesBefore $next,
    ) {
    }
}
