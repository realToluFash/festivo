<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

use App\Enum\RoomFeatureKind;
use Psl\Iter;
use Psl\Vec;

/** A feature's name as placed, in points from the room's inside top-left: where says on, beside or margin, and a margin name carries its line, ending on the feature; fits says its line is clear of every name, full that neither margin had room for it, which a smaller plan makes, and gaps the tables' names a closed-in feature's line passes, each breaking only the run that crosses it. */
final readonly class Chip
{
    /**
     * @param list<string>     $lines
     * @param list<Point>|null $leader
     * @param list<Box>        $gaps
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
        public array $gaps = [],
    ) {
    }

    public function box(): Box
    {
        return Box::around($this->x, $this->y, $this->w, $this->h);
    }

    /** @return list<Segment> the whole route, through the names it breaks at */
    public function route(): array
    {
        return Segment::path($this->leader ?? []);
    }

    /** @return list<Segment> what is drawn: the route less a point beyond each name a run crosses */
    public function segments(): array
    {
        return Vec\flat_map($this->route(), fn (Segment $one): array => $one->outside(Vec\map(
            Vec\filter($this->gaps, $one->cuts(...)),
            static fn (Box $name): Box => $name->grown(1.0),
        )));
    }

    /** @return list<list<Point>> the drawn line as runs, each a polyline */
    public function runs(): array
    {
        $runs = [];
        foreach ($this->segments() as $one) {
            $last = Iter\last($runs);
            $end = null === $last ? null : Iter\last($last);
            if (null !== $last && null !== $end && $end->is($one->from)) {
                $runs[Iter\count($runs) - 1][] = $one->to;
            } else {
                $runs[] = [$one->from, $one->to];
            }
        }

        return $runs;
    }
}
