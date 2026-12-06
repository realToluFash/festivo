<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

use App\Domain\Seating\FloorGeometry;
use Psl\Math;
use Psl\Vec;

/** @phpstan-import-type Box from FloorGeometry as FloorBox */
final readonly class Box
{
    private const float SLIVER = 1.0;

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

    public function moved(float $dx, float $dy): self
    {
        return new self($this->x0 + $dx, $this->y0 + $dy, $this->x1 + $dx, $this->y1 + $dy);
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

    /** The strip straight between the two: across, the gap between them, or their overlap where they share a span. */
    public function stripTo(self $other): self
    {
        $span = static fn (float $a0, float $a1, float $b0, float $b1): array => match (true) {
            $a1 <= $b0 => [$a1, $b0],
            $b1 <= $a0 => [$b1, $a0],
            default => [Math\maxva($a0, $b0), Math\minva($a1, $b1)],
        };
        [$x0, $x1] = $span($this->x0, $this->x1, $other->x0, $other->x1);
        [$y0, $y1] = $span($this->y0, $this->y1, $other->y0, $other->y1);

        return new self($x0, $y0, $x1, $y1);
    }

    /** @return list<self> what of this box no name covers; a part under 1 pt across counts as covered */
    public function uncovered(self ...$names): array
    {
        $kept = static fn (self $one): bool => $one->x1 >= $one->x0 && $one->y1 >= $one->y0;
        $corners = Vec\filter([new self($this->x0, $this->y0, $this->x1 - self::SLIVER, $this->y1 - self::SLIVER)], $kept);

        foreach ($names as $name) {
            $reach = new self($name->x0 - self::SLIVER, $name->y0 - self::SLIVER, $name->x1, $name->y1);
            $corners = Vec\flat_map($corners, static function (self $part) use ($reach, $kept): array {
                if (!$part->crosses($reach)) {
                    return [$part];
                }
                $y0 = Math\maxva($part->y0, $reach->y0);
                $y1 = Math\minva($part->y1, $reach->y1);

                return Vec\filter([
                    new self($part->x0, $part->y0, $part->x1, $reach->y0),
                    new self($part->x0, $reach->y1, $part->x1, $part->y1),
                    new self($part->x0, $y0, $reach->x0, $y1),
                    new self($reach->x1, $y0, $part->x1, $y1),
                ], $kept);
            });
        }

        return Vec\map($corners, static fn (self $one): self => new self($one->x0, $one->y0, $one->x1 + self::SLIVER, $one->y1 + self::SLIVER));
    }

    public function centre(): Point
    {
        return new Point(($this->x0 + $this->x1) / 2, ($this->y0 + $this->y1) / 2);
    }
}
