<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

/** Where the room draws on the paper, in points: its scale per centimetre and its inside top-left; with a key beside it, the line it centres on and how far right its margin names may reach. */
final readonly class Frame
{
    public function __construct(
        public float $s,
        public float $ox,
        public float $oy,
        public float $w,
        public float $h,
        public ?float $mid = null,
        public ?float $right = null,
    ) {
    }

    public function right(): float
    {
        return $this->right ?? $this->w - Sheet::PRINTABLE;
    }

    public function mid(): float
    {
        return $this->mid ?? $this->w / 2;
    }

    public function at(float $xCm, float $yCm): Point
    {
        return new Point($this->ox + $xCm * $this->s, $this->oy + $yCm * $this->s);
    }

    public function with(?float $s = null, ?float $ox = null, ?float $oy = null, ?float $mid = null): self
    {
        return new self($s ?? $this->s, $ox ?? $this->ox, $oy ?? $this->oy, $this->w, $this->h, $mid ?? $this->mid, $this->right);
    }
}
