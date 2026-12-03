<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** A table's, row's or seat's printed name and count: its anchor in cm, how far below it the words start and their size, in points. */
final readonly class Label
{
    public function __construct(
        public float $xCm,
        public float $yCm,
        public float $w,
        public float $h,
        public bool $beside,
        public float $below = 0.0,
    ) {
    }

    public function box(float $pt): Box
    {
        $x0 = $this->beside ? $this->xCm * $pt : $this->xCm * $pt - $this->w / 2;

        $y0 = $this->yCm * $pt + $this->below;

        return new Box($x0, $y0, $x0 + $this->w, $y0 + $this->h);
    }
}
