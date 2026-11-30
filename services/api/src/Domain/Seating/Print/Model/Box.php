<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

use App\Domain\Seating\FloorGeometry;
use Psl\Math;

/** @phpstan-import-type Box from FloorGeometry as FloorBox */
final readonly class Box
{
    public function __construct(
        public float $x0,
        public float $y0,
        public float $x1,
        public float $y1,
    ) {
    }

    /** @param FloorBox $box */
    public static function of(array $box): self
    {
        return new self($box['x0'], $box['y0'], $box['x1'], $box['y1']);
    }

    public static function around(float $x, float $y, float $w, float $h): self
    {
        return new self($x - $w / 2, $y - $h / 2, $x + $w / 2, $y + $h / 2);
    }

    public function crosses(self $other): bool
    {
        return $this->x0 < $other->x1 && $other->x0 < $this->x1 && $this->y0 < $other->y1 && $other->y0 < $this->y1;
    }

    public function grown(float $by): self
    {
        return new self($this->x0 - $by, $this->y0 - $by, $this->x1 + $by, $this->y1 + $by);
    }

    public function scaled(float $by): self
    {
        return new self($this->x0 * $by, $this->y0 * $by, $this->x1 * $by, $this->y1 * $by);
    }

    public function gapTo(self $other): float
    {
        $dx = Math\maxva(0.0, $this->x0 - $other->x1, $other->x0 - $this->x1);
        $dy = Math\maxva(0.0, $this->y0 - $other->y1, $other->y0 - $this->y1);

        return Math\sqrt($dx ** 2 + $dy ** 2);
    }

    public function contains(Point $point): bool
    {
        return $this->x0 <= $point->x && $point->x <= $this->x1 && $this->y0 <= $point->y && $point->y <= $this->y1;
    }

    public function centre(): Point
    {
        return new Point(($this->x0 + $this->x1) / 2, ($this->y0 + $this->y1) / 2);
    }
}
