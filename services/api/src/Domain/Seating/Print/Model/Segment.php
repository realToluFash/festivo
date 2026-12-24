<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

use Psl\Iter;
use Psl\Math;
use Psl\Vec;

final readonly class Segment
{
    public function __construct(
        public Point $from,
        public Point $to,
    ) {
    }

    /**
     * @param list<Point> $points
     *
     * @return list<self>
     */
    public static function path(array $points): array
    {
        $segments = [];
        $count = Iter\count($points);
        for ($i = 1; $i < $count; ++$i) {
            $segments[] = new self($points[$i - 1], $points[$i]);
        }

        return $segments;
    }

    /** Liang–Barsky; touching an edge does not count. */
    public function cuts(Box $box): bool
    {
        [$ax, $bx, $ay, $by] = [$this->from->x, $this->to->x, $this->from->y, $this->to->y];
        if (($ax > $bx ? $ax : $bx) <= $box->x0 || ($ax < $bx ? $ax : $bx) >= $box->x1 || ($ay > $by ? $ay : $by) <= $box->y0 || ($ay < $by ? $ay : $by) >= $box->y1) {
            return false;
        }
        $within = $this->within($box);

        return null !== $within && $within[1] - $within[0] > 1e-6;
    }

    /**
     * @param list<Box> $boxes
     *
     * @return list<self> the pieces of this segment outside every box
     */
    public function outside(array $boxes): array
    {
        $cuts = [];
        foreach ($boxes as $box) {
            $within = $this->within($box);
            if (null !== $within && $within[1] - $within[0] > 1e-6) {
                $cuts[] = $within;
            }
        }
        $cuts = Vec\sort($cuts, static fn (array $a, array $b): int => $a[0] <=> $b[0]);

        $pieces = [];
        $from = 0.0;
        foreach ([...$cuts, [1.0, 1.0]] as [$start, $end]) {
            if ($start - $from > 1e-6) {
                $pieces[] = new self($this->at($from), $this->at($start));
            }
            $from = Math\maxva($from, $end);
        }

        return $pieces;
    }

    private function at(float $t): Point
    {
        return new Point($this->from->x + $t * ($this->to->x - $this->from->x), $this->from->y + $t * ($this->to->y - $this->from->y));
    }

    /** @return ?array{float, float} how far along this segment it is inside the box, from 0 at its start to 1 at its end */
    private function within(Box $box): ?array
    {
        $dx = $this->to->x - $this->from->x;
        $dy = $this->to->y - $this->from->y;
        $t0 = 0.0;
        $t1 = 1.0;

        foreach ([[-$dx, $this->from->x - $box->x0], [$dx, $box->x1 - $this->from->x], [-$dy, $this->from->y - $box->y0], [$dy, $box->y1 - $this->from->y]] as [$p, $q]) {
            if (0.0 === $p) {
                if ($q <= 0) {
                    return null;
                }

                continue;
            }
            $t = $q / $p;
            if ($p < 0) {
                $t0 = Math\maxva($t0, $t);
            } else {
                $t1 = Math\minva($t1, $t);
            }
        }

        return $t0 <= $t1 ? [$t0, $t1] : null;
    }

    public function meets(self $other): bool
    {
        return self::side($this->from, $this->to, $other->from) * self::side($this->from, $this->to, $other->to) < 0
            && self::side($other->from, $other->to, $this->from) * self::side($other->from, $other->to, $this->to) < 0;
    }

    /** Whether the two cross, touch, or run closer than $gap anywhere, along each other or end to side. */
    public function near(self $other, float $gap): bool
    {
        return $this->meets($other) || Math\minva(
            $this->distanceTo($other->from),
            $this->distanceTo($other->to),
            $other->distanceTo($this->from),
            $other->distanceTo($this->to),
        ) < $gap;
    }

    public function distanceTo(Point $point): float
    {
        $dx = $this->to->x - $this->from->x;
        $dy = $this->to->y - $this->from->y;
        $length = $dx * $dx + $dy * $dy;
        $along = 0.0 === $length ? 0.0 : (($point->x - $this->from->x) * $dx + ($point->y - $this->from->y) * $dy) / $length;
        $t = match (true) {
            $along < 0.0 => 0.0,
            $along > 1.0 => 1.0,
            default => $along,
        };

        return Math\sqrt(($this->from->x + $t * $dx - $point->x) ** 2 + ($this->from->y + $t * $dy - $point->y) ** 2);
    }

    private static function side(Point $a, Point $b, Point $c): int
    {
        return (($b->x - $a->x) * ($c->y - $a->y) - ($b->y - $a->y) * ($c->x - $a->x)) <=> 0.0;
    }
}
