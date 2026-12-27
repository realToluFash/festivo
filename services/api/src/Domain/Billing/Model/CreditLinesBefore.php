<?php

declare(strict_types=1);

namespace App\Domain\Billing\Model;

use DateTimeImmutable;
use Psl\Str;

/** Where a page of credit lines ends: the next page starts with the line written before it. */
final readonly class CreditLinesBefore
{
    public function __construct(
        public DateTimeImmutable $at,
        public string $key,
    ) {
    }

    public function __toString(): string
    {
        return Str\format('%s_%s', $this->at->format('Y-m-d\TH:i:s'), $this->key);
    }
}
