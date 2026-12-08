<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Part;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Segment;
use Closure;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** Where a reference off its item goes, as the design demo's printLines.ts finds it: the nearest spot whose box is clear and whose 0.75 pt line reaches the item's dot straight, or with one bend along an aisle, keeping off every other item's top and chairs, every reference, name and chip, and 1.2 pt from every other line. A line passing within SQUEEZE of another item costs SQUEEZE_COST more, so it goes the way past fewest tables. */
final class ReferenceLines
{
    public const float LINE_PT = 0.75;

    public const float DOT_R = 1.6;

    private const float LINE_ROOM = 1.2;

    private const float PART_ROOM = 0.3 + self::LINE_PT / 2;

    private const float BEND = 3.0;

    private const float SQUEEZE = 3.0;

    private const float SQUEEZE_COST = 12.0;

    private const float SHORTEST = 4.0;

    private const float PIECE = 8.0;

    private const int BLOCKERS = 4;

    private const float NEAR = 24.0;

    private const int BEARINGS = 64;

    /** @var array{list<array{float, float, float, float, float}>, list<array{float, float, float, float, float}>}|null */
    private static ?array $offsets = null;

    /** @var Grid<Part> */
    private Grid $parts;

    /** @var Grid<Segment> */
    private Grid $lines;

    /** @var Grid<Box> */
    private Grid $boxes;

    /** @var list<Part|Box|Segment> what last turned a line away, tried first on the next, which mostly runs beside it */
    private array $blockers = [];

    /** @param list<Part> $parts */
    public function __construct(array $parts)
    {
        $this->parts = new Grid();
        $this->lines = new Grid();
        $this->boxes = new Grid();
        foreach ($parts as $part) {
            $this->parts->add($part->box, $part);
        }
    }

    /** @param list<Point>|null $leader */
    public function placed(Box $box, ?array $leader): void
    {
        $this->line($leader);
        $grown = $box->grown(0.5);
        $this->boxes->add($grown, $grown);
    }

    /** @param list<Point>|null $leader */
    public function chip(Box $box, ?array $leader): void
    {
        $this->line($leader);
        $grown = $box->grown(1.0);
        $this->boxes->add($grown, $grown);
    }

    /**
     * @param Box $bounds where the reference may print, checked before $boxClear for the many spots off the sheet or the part
     *
     * @return array{Box, list<Point>}|null
     */
    public function route(Point $dot, float $w, float $h, string $owner, Box $bounds, Closure $boxClear): ?array
    {
        [$close, $far] = self::offsets();

        return $this->nearest($close, $dot, $w, $h, $owner, $bounds, $boxClear)
            ?? $this->nearest($far, $dot, $w, $h, $owner, $bounds, $boxClear);
    }

    /**
     * @param list<array{float, float, float, float, float}> $offsets
     *
     * @return array{Box, list<Point>}|null
     */
    private function nearest(array $offsets, Point $dot, float $w, float $h, string $owner, Box $bounds, Closure $boxClear): ?array
    {
        $best = null;
        $bestCost = \INF;
        $alongBlocked = [];
        $blockedAlong = function (Point $corner) use ($dot, $owner, &$alongBlocked): bool {
            $x = $corner->x <=> $dot->x;
            $y = $corner->y <=> $dot->y;
            if ($corner->is($dot) || Math\abs($corner->x - $dot->x) + Math\abs($corner->y - $dot->y) < self::PIECE) {
                return false;
            }

            return $alongBlocked[$x . ',' . $y] ??= $this->blockedNearDot([new Point($dot->x + $x * self::PIECE, $dot->y + $y * self::PIECE), $dot], $owner);
        };
        $bearings = $this->bearingsFrom($dot, $owner);
        $turnedAt = [];

        foreach ($offsets as [$dx, $dy, $reach, $adx, $ady]) {
            if (null !== $best && $reach > $bestCost) {
                break;
            }
            if ($adx < $w / 2 + self::DOT_R + 1 && $ady < $h / 2 + self::DOT_R + 1) {
                continue;
            }
            $x = $dot->x + $dx;
            $y = $dot->y + $dy;
            if ($x - $w / 2 < $bounds->x0 || $x + $w / 2 > $bounds->x1 || $y - $h / 2 < $bounds->y0 || $y + $h / 2 > $bounds->y1) {
                continue;
            }
            $box = Box::around($x, $y, $w, $h);
            if (!$boxClear($box)) {
                continue;
            }
            $options = [[[self::exitOf($box, $dot), $dot], $reach]];
            $bent = $adx + $ady + self::BEND;
            foreach ([new Point($x, $dot->y), new Point($dot->x, $y)] as $corner) {
                if (!$blockedAlong($corner) && !$box->grown(1.0)->contains($corner) && !$corner->is($dot)) {
                    $options[] = [[self::exitOf($box, $corner), $corner, $dot], $bent];
                }
            }

            foreach ($options as [$path, $cost]) {
                if (null !== $best && $cost >= $bestCost) {
                    break;
                }
                if (self::length($path) < self::SHORTEST) {
                    continue;
                }
                if (2 === Iter\count($path)) {
                    $at = self::bearingOf($path[0], $dot);
                    $line = new Segment($path[0], $dot);
                    $turned = isset($turnedAt[$at]) && $this->turnsAway($line, self::boxOf($line, self::PART_ROOM + self::SQUEEZE), $owner, $turnedAt[$at])
                        ? $turnedAt[$at]
                        : $this->onBearing($bearings[$at] ?? [], $path[0], $dot, $owner);
                    if (null !== $turned) {
                        $turnedAt[$at] = $turned;
                        continue;
                    }
                }
                $squeezed = $this->clearOf($path, $owner, $bestCost - $cost);
                if ($squeezed >= 0 && $cost + $squeezed * self::SQUEEZE_COST < $bestCost) {
                    $best = [$box, $path];
                    $bestCost = $cost + $squeezed * self::SQUEEZE_COST;
                }
            }
        }

        return $best;
    }

    /**
     * @param list<Point> $path
     * @param float       $under what the squeezes must cost less than for the line to beat the best so far
     *
     * @return int how many other items the line squeezes past, or -1 when it is not clear or cannot beat the best
     */
    private function clearOf(array $path, string $owner, float $under): int
    {
        if ($this->blockedNearDot($path, $owner)) {
            return -1;
        }
        $squeezed = [];

        foreach (Segment::path($path) as $segment) {
            $span = self::boxOf($segment, self::PART_ROOM + self::SQUEEZE);
            foreach ($this->parts->near($span) as $part) {
                if ($part->owner === $owner || !$span->crosses($part->box)) {
                    continue;
                }
                $gap = match (true) {
                    $part->round => $segment->distanceTo(new Point($part->x, $part->y)) - $part->r,
                    $segment->cuts($part->box->grown(self::PART_ROOM)) => 0.0,
                    default => self::SQUEEZE,
                };
                if ($gap < self::PART_ROOM) {
                    return -1;
                }
                if ($gap < self::PART_ROOM + self::SQUEEZE) {
                    $squeezed[$part->owner] = true;
                    if (Iter\count($squeezed) * self::SQUEEZE_COST >= $under) {
                        return -1;
                    }
                }
            }
            $reach = self::boxOf($segment, 0.0);
            if (null !== $this->boxes->first($reach, $segment->cuts(...)) || null !== $this->lines->first($reach, static fn (Segment $other): bool => $segment->near($other, self::LINE_ROOM))) {
                return -1;
            }
        }

        return Iter\count($squeezed);
    }

    /**
     * @param list<Point> $path
     *
     * @return bool whether something clearOf turns the line away for lies on it, found from the dot outwards in short pieces, so a line into a crowd is turned away without reading everything beside its whole length
     */
    private function blockedNearDot(array $path, string $owner): bool
    {
        foreach (Vec\reverse(Segment::path($path)) as $segment) {
            $span = self::boxOf($segment, self::PART_ROOM + self::SQUEEZE);
            foreach ($this->blockers as $blocker) {
                if ($this->turnsAway($segment, $span, $owner, $blocker)) {
                    return true;
                }
            }
            $dx = $segment->from->x - $segment->to->x;
            $dy = $segment->from->y - $segment->to->y;
            $pieces = (int) Math\ceil(Math\maxva(Math\abs($dx), Math\abs($dy), 1.0) / self::PIECE);

            for ($i = 0; $i < $pieces; ++$i) {
                $reach = self::boxOf(new Segment(
                    new Point($segment->to->x + $dx * $i / $pieces, $segment->to->y + $dy * $i / $pieces),
                    new Point($segment->to->x + $dx * ($i + 1) / $pieces, $segment->to->y + $dy * ($i + 1) / $pieces),
                ), 0.0);
                $turns = fn (Part|Box|Segment $one): bool => $this->turnsAway($segment, $span, $owner, $one);
                $one = $this->parts->first($reach->grown(self::PART_ROOM), $turns) ?? $this->boxes->first($reach, $turns) ?? $this->lines->first($reach, $turns);
                if (null !== $one) {
                    $this->blockers = [$one, ...Vec\take(Vec\filter($this->blockers, static fn (object $kept): bool => $kept !== $one), self::BLOCKERS - 1)];

                    return true;
                }
            }
        }

        return false;
    }

    /** @return array<int, list<Part|Box|Segment>> what lies within NEAR of a dot, by the BEARINGS sectors round it that it spans, so a straight line into the dot is first tried against what lies on its own bearing */
    private function bearingsFrom(Point $dot, string $owner): array
    {
        $around = Box::around($dot->x, $dot->y, 2 * self::NEAR, 2 * self::NEAR);
        $width = 2 * \M_PI / self::BEARINGS;
        $sectors = [];
        $near = [
            ...Vec\map(Vec\filter(Vec\values($this->parts->near($around)), static fn (Part $part): bool => $part->owner !== $owner), static fn (Part $part): array => [$part, $part->box->grown(self::PART_ROOM)]),
            ...Vec\map(Vec\values($this->boxes->near($around)), static fn (Box $box): array => [$box, $box]),
            ...Vec\map(Vec\values($this->lines->near($around)), static fn (Segment $line): array => [$line, self::boxOf($line, self::LINE_ROOM)]),
        ];

        foreach ($near as [$one, $extent]) {
            if ($extent->contains($dot)) {
                for ($at = 0; $at < self::BEARINGS; ++$at) {
                    $sectors[$at][] = $one;
                }
                continue;
            }
            $centre = $extent->centre();
            $towards = Math\atan2($centre->y - $dot->y, $centre->x - $dot->x);
            $spread = 0.0;
            foreach ([[$extent->x0, $extent->y0], [$extent->x1, $extent->y0], [$extent->x1, $extent->y1], [$extent->x0, $extent->y1]] as [$x, $y]) {
                $off = Math\atan2($y - $dot->y, $x - $dot->x) - $towards;
                $spread = Math\maxva($spread, Math\abs(Math\atan2(Math\sin($off), Math\cos($off))));
            }
            $first = (int) Math\floor(($towards - $spread + \M_PI) / $width);
            $last = (int) Math\floor(($towards + $spread + \M_PI) / $width);
            for ($at = $first; $at <= $last; ++$at) {
                $sectors[(($at % self::BEARINGS) + self::BEARINGS) % self::BEARINGS][] = $one;
            }
        }

        return $sectors;
    }

    private static function bearingOf(Point $from, Point $dot): int
    {
        return ((int) Math\floor((Math\atan2($from->y - $dot->y, $from->x - $dot->x) + \M_PI) / (2 * \M_PI / self::BEARINGS))) % self::BEARINGS;
    }

    /**
     * @param list<Part|Box|Segment> $onBearing what lies near the dot on the line's bearing
     *
     * @return Part|Box|Segment|null the first of them that turns the straight line away
     */
    private function onBearing(array $onBearing, Point $from, Point $dot, string $owner): Part|Box|Segment|null
    {
        $segment = new Segment($from, $dot);
        $span = self::boxOf($segment, self::PART_ROOM + self::SQUEEZE);

        return Iter\search($onBearing, fn (Part|Box|Segment $one): bool => $this->turnsAway($segment, $span, $owner, $one));
    }

    /** @return bool whether clearOf turns a line with this segment away for the part, reference or line */
    private function turnsAway(Segment $segment, Box $span, string $owner, Part|Box|Segment $one): bool
    {
        return match (true) {
            $one instanceof Part => $one->owner !== $owner && $span->crosses($one->box) && ($one->round ? $segment->distanceTo(new Point($one->x, $one->y)) - $one->r < self::PART_ROOM : $segment->cuts($one->box->grown(self::PART_ROOM))),
            $one instanceof Box => $segment->cuts($one),
            default => $segment->near($one, self::LINE_ROOM),
        };
    }

    /** @param list<Point>|null $leader */
    private function line(?array $leader): void
    {
        foreach (Segment::path($leader ?? []) as $segment) {
            $this->lines->add(self::boxOf($segment, self::LINE_ROOM), $segment);
        }
    }

    public static function boxOf(Segment $segment, float $room): Box
    {
        [$ax, $bx, $ay, $by] = [$segment->from->x, $segment->to->x, $segment->from->y, $segment->to->y];

        return new Box(($ax < $bx ? $ax : $bx) - $room, ($ay < $by ? $ay : $by) - $room, ($ax > $bx ? $ax : $bx) + $room, ($ay > $by ? $ay : $by) + $room);
    }

    private static function exitOf(Box $box, Point $toward): Point
    {
        $centre = $box->centre();
        $hw = ($box->x1 - $box->x0) / 2 + 1;
        $hh = ($box->y1 - $box->y0) / 2 + 1;
        $dx = $toward->x - $centre->x;
        $dy = $toward->y - $centre->y;
        $across = 0.0 === $dx ? \INF : $hw / ($dx < 0 ? -$dx : $dx);
        $down = 0.0 === $dy ? \INF : $hh / ($dy < 0 ? -$dy : $dy);
        $t = $across < $down ? $across : $down;

        return new Point($centre->x + $dx * $t, $centre->y + $dy * $t);
    }

    /** @param list<Point> $path */
    private static function length(array $path): float
    {
        $sum = 0.0;
        foreach (Segment::path($path) as $one) {
            $sum += Math\sqrt(($one->to->x - $one->from->x) ** 2 + ($one->to->y - $one->from->y) ** 2);
        }

        return $sum;
    }

    /** @return array{list<array{float, float, float, float, float}>, list<array{float, float, float, float, float}>} every spot to try round a dot, nearest first, fine steps close in and coarse ones further out: those close by, then the rest, tried only when none close by is clear */
    private static function offsets(): array
    {
        if (null !== self::$offsets) {
            return self::$offsets;
        }
        $steps = static function (float $near, float $far, float $fine, float $coarse): array {
            $out = [0.0];
            for ($at = $fine; $at <= $near; $at += $fine) {
                $out[] = $at;
                $out[] = -$at;
            }
            for ($at = $near + $coarse; $at <= $far; $at += $coarse) {
                $out[] = $at;
                $out[] = -$at;
            }

            return $out;
        };
        $all = [];
        foreach ($steps(30.0, 160.0, 1.2, 4.0) as $dx) {
            foreach ($steps(30.0, 200.0, 1.5, 4.0) as $dy) {
                $all[] = [$dx, $dy, Math\sqrt($dx ** 2 + $dy ** 2), Math\abs($dx), Math\abs($dy)];
            }
        }

        $all = Vec\sort($all, static fn (array $a, array $b): int => $a[2] <=> $b[2]);
        $close = /** @param array{float, float, float, float, float} $one */ static fn (array $one): bool => Math\abs($one[0]) <= 40 && Math\abs($one[1]) <= 60;

        return self::$offsets = [Vec\filter($all, $close), Vec\filter($all, static fn (array $one): bool => !$close($one))];
    }
}
