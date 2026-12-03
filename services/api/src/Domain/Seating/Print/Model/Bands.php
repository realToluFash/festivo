<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** sc-111738's bands above and below a keyed plan, in points from the room's inside top-left: how high a name may reach and how low, what else they hold, and whether only the band nearer the feature is tried. */
final readonly class Bands
{
    /** @param list<Box> $taken */
    public function __construct(
        public float $top,
        public float $foot,
        public array $taken,
        public bool $nearOnly,
    ) {
    }

    public function anywhere(): self
    {
        return new self($this->top, $this->foot, $this->taken, false);
    }
}
