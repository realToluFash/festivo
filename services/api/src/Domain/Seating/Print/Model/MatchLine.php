<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** sc-124567: the dashed line along an edge a part shares with its neighbour, in points on the paper, and where the neighbour's name sits in the strip past it, turned −90° on a left or right edge. */
final readonly class MatchLine
{
    public function __construct(
        public string $letter,
        public Point $from,
        public Point $to,
        public Point $label,
        public bool $upright,
    ) {
    }
}
