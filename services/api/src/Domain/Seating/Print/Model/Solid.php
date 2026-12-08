<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

use Psl\Math;

/** A table, row or seat with its chairs: a round table as its circle, anything else as the box it covers. */
final readonly class Solid
{
    private function __construct(
        public Box $box,
        public ?float $radius,
    ) {
    }

    public static function boxed(Box $box): self
    {
        return new self($box, null);
    }

    public static function round(float $x, float $y, float $radius): self
    {
        return new self(Box::around($x, $y, 2 * $radius, 2 * $radius), $radius);
    }

    public function scaled(float $by): self
    {
        return new self($this->box->scaled($by), null === $this->radius ? null : $this->radius * $by);
    }

    public function moved(float $dx, float $dy): self
    {
        return new self($this->box->moved($dx, $dy), $this->radius);
    }

    public function hits(Box $box): bool
    {
        return null === $this->radius ? $box->crosses($this->box) : $this->fromCentre($box) < $this->radius;
    }

    public function gapTo(Box $box): float
    {
        return null === $this->radius ? $box->gapTo($this->box) : Math\maxva(0.0, $this->fromCentre($box) - $this->radius);
    }

    /** Read for every spot a reference is tried at, so in plain comparisons rather than Psl's (sc-124567). */
    private function fromCentre(Box $box): float
    {
        $cx = ($this->box->x0 + $this->box->x1) / 2;
        $cy = ($this->box->y0 + $this->box->y1) / 2;
        $dx = match (true) {
            $box->x0 > $cx => $box->x0 - $cx,
            $cx > $box->x1 => $cx - $box->x1,
            default => 0.0,
        };
        $dy = match (true) {
            $box->y0 > $cy => $box->y0 - $cy,
            $cy > $box->y1 => $cy - $box->y1,
            default => 0.0,
        };

        return Math\sqrt($dx ** 2 + $dy ** 2);
    }
}
