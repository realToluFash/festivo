<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

use App\Enum\RoomFeatureKind;
use Psl\Iter;

/** A feature's name as placed, in points from the room's inside top-left: where says on, beside or margin, and a margin name carries its line, ending on the feature; fits says its line is clear of every name, and full that the margin had no room for it, which a smaller plan makes. */
final readonly class Chip
{
    /**
     * @param list<string>     $lines
     * @param list<Point>|null $leader
     */
    public function __construct(
        public RoomFeatureKind $kind,
        public array $lines,
        public float $x,
        public float $y,
        public float $w,
        public float $h,
        public string $where,
        public ?array $leader,
        public bool $fits,
        public bool $full = false,
    ) {
    }

    public function box(): Box
    {
        return Box::around($this->x, $this->y, $this->w, $this->h);
    }

    /** @return list<Segment> */
    public function segments(): array
    {
        $segments = [];
        $points = $this->leader ?? [];
        $count = Iter\count($points);
        for ($i = 1; $i < $count; ++$i) {
            $segments[] = new Segment($points[$i - 1], $points[$i]);
        }

        return $segments;
    }
}
