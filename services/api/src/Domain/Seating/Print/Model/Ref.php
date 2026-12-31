<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** An item's reference as placed, in points on the paper: on its own top, or off its item on a line ending in a dot on it; fits says it found such a line. */
final readonly class Ref
{
    /** @param list<Point>|null $leader */
    public function __construct(
        public string $id,
        public string $text,
        public float $px,
        public Box $box,
        public bool $inside,
        public bool $fits,
        public ?array $leader,
    ) {
    }
}
