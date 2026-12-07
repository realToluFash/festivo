<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** A table's top or a chair, in points on the paper: a circle, or the box a long top covers. */
final readonly class Part
{
    public function __construct(
        public string $owner,
        public bool $round,
        public float $x,
        public float $y,
        public float $r,
        public Box $box,
    ) {
    }
}
