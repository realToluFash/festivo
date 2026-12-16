<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

/** An event's ceilings as sent, in the minor unit: one for the whole event, and one per category that has one. */
final readonly class Ceilings
{
    /** @param array<string, int> $categoryMinor by category, in the nine's order */
    public function __construct(
        public ?int $wholeMinor,
        public array $categoryMinor,
    ) {
    }
}
