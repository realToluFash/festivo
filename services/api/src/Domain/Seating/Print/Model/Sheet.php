<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** In points: the room's inside, where it sits on the paper, and how far a name may reach below its bottom wall. */
final readonly class Sheet
{
    public const float PRINTABLE = 12.0;

    public function __construct(
        public float $roomW,
        public float $roomH,
        public float $left,
        public float $paperW,
        public float $below,
    ) {
    }

    public function foot(): float
    {
        return $this->roomH + $this->below;
    }

    public function holds(Box $box): bool
    {
        return $box->x0 + $this->left >= self::PRINTABLE
            && $box->x1 + $this->left <= $this->paperW - self::PRINTABLE
            && $box->y0 >= 0.0
            && $box->y1 <= $this->foot();
    }
}
