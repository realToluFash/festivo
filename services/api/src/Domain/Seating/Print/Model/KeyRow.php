<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** One line of the key, or a section's name over its items; y is the middle of its first line. */
final readonly class KeyRow
{
    /** @param list<string> $lines */
    public function __construct(
        public ?string $ref,
        public array $lines,
        public string $count,
        public float $x,
        public float $y,
        public int $column,
    ) {
    }

    public function isSection(): bool
    {
        return null === $this->ref;
    }
}
