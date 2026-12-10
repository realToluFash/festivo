<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

final readonly class Point
{
    public function __construct(
        public float $x,
        public float $y,
    ) {
    }

    public function is(self $other): bool
    {
        return $this->x === $other->x && $this->y === $other->y;
    }
}
