<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

use Psl\Math;

final readonly class Segment
{
    public function __construct(
        public Point $from,
        public Point $to,
    ) {
    }

    /** Liang–Barsky; touching an edge does not count. */
    public function cuts(Box $box): bool
    {
        $dx = $this->to->x - $this->from->x;
        $dy = $this->to->y - $this->from->y;
        $t0 = 0.0;
        $t1 = 1.0;

        foreach ([[-$dx, $this->from->x - $box->x0], [$dx, $box->x1 - $this->from->x], [-$dy, $this->from->y - $box->y0], [$dy, $box->y1 - $this->from->y]] as [$p, $q]) {
            if (0.0 === $p) {
                if ($q <= 0) {
                    return false;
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

        return $t1 - $t0 > 1e-6;
    }

    public function meets(self $other): bool
    {
        return self::side($this->from, $this->to, $other->from) * self::side($this->from, $this->to, $other->to) < 0
            && self::side($other->from, $other->to, $this->from) * self::side($other->from, $other->to, $this->to) < 0;
    }

    private static function side(Point $a, Point $b, Point $c): int
    {
        return (($b->x - $a->x) * ($c->y - $a->y) - ($b->y - $a->y) * ($c->x - $a->x)) <=> 0.0;
    }
}
