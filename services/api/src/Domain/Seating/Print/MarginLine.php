<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Segment;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** The route of a margin name's line to its dot: straight runs and right-angle bends, at most four, from the margin at $edge, in points from the room's inside top-left. */
final class MarginLine
{
    public const int MOST_BENDS = 4;

    /** How close a line may come to another line or its dot, in points: the dot's 1.6 pt radius and both strokes' halves, rounded up. */
    public const float APART = 2.5;

    private const float OFF = 0.5;

    private const float NAME = 1e6;

    private const string START = 's';

    private const string BEFORE = 'b';

    private const string AFTER = 'a';

    private const string BENT = 't';

    /** @var array<string, list<array{float, float}>> */
    private array $blocked = [];

    /** @var array<string, array{list<float>, list<float>}> */
    private array $merged = [];

    /** @var list<float> */
    private array $xs;

    /** @var list<float> */
    private array $ys;

    /** @var list<string> */
    private array $xNames;

    /** @var list<string> */
    private array $yNames;

    /**
     * @param list<Box>     $walls  what no line may pass: every name, or only the features' names when the line may break at a table's
     * @param list<Segment> $drawn  the lines already drawn, which this one may not cross
     * @param list<float>   $starts where the name may sit in the margin, in the order to try
     */
    public function __construct(
        private readonly array $walls,
        private readonly array $drawn,
        private readonly float $edge,
        private readonly array $starts,
        private readonly Box $room,
    ) {
        $inside = static fn (float $at, float $low, float $high): bool => $at > $low && $at < $high;
        $this->xs = Vec\sort(Vec\filter(
            Vec\flat_map($walls, static fn (Box $one): array => [$one->x0 - self::OFF, $one->x1 + self::OFF]),
            static fn (float $x): bool => $inside($x, $room->x0, $room->x1),
        ));
        $this->ys = Vec\sort(Vec\filter(
            [...Vec\flat_map($walls, static fn (Box $one): array => [$one->y0 - self::OFF, $one->y1 + self::OFF]), ...$starts],
            static fn (float $y): bool => $inside($y, $room->y0 - self::OFF, $room->y1 + self::OFF),
        ));
        $this->xNames = Vec\map($this->xs, static fn (float $x): string => 'v' . self::key($x));
        $this->yNames = Vec\map($this->ys, static fn (float $y): string => 'h' . self::key($y));
    }

    /** @return array<string, list<Point>> by where the name sits in the margin, the line with the fewest bends from there to the dot, starting off along the name's row */
    public function from(Point $dot): array
    {
        $starts = [];
        foreach ($this->starts as $y) {
            $starts[self::key($y)] = true;
        }
        $found = [];
        $seen = [];
        $nodes = [];
        $enter = function (bool $across, float $line, string $named, float $through, ?int $parent, Point $at) use (&$nodes, &$seen): void {
            foreach ($seen[$named] ?? [] as [$low, $high]) {
                if ($through > $low && $through < $high) {
                    return;
                }
            }
            $free = $this->free($across, $line, $through);
            if (null === $free) {
                return;
            }
            $seen[$named][] = $free;
            $nodes[] = [$across, $line, $through, $free, $parent, $at, null === $parent ? 1 : (int) $nodes[$parent][6] + 1, $named];
        };
        $dotX = 'v' . self::key($dot->x);
        $dotY = 'h' . self::key($dot->y);
        $enter(true, $dot->y, $dotY, $dot->x, null, $dot);
        $enter(false, $dot->x, $dotX, $dot->y, null, $dot);

        for ($at = 0; $at < Iter\count($nodes); ++$at) {
            [$across, $line, $through, [$low, $high], , , $depth, $named] = $nodes[$at];

            $row = Str\slice($named, 1);
            if ($across && isset($starts[$row]) && !isset($found[$row])
                && ($this->edge < $through ? $low <= $this->edge : $high >= $this->edge)) {
                $found[$row] = [new Point($this->edge, $line), ...$this->pathTo($nodes, $at)];
            }
            if ($depth > self::MOST_BENDS) {
                continue;
            }
            [$stops, $names] = $across ? [$this->xs, $this->xNames] : [$this->ys, $this->yNames];
            for ($i = self::firstAbove($stops, $low); $i < Iter\count($stops) && $stops[$i] < $high; ++$i) {
                $turn = $stops[$i];
                if (Math\abs($turn - $through) > 1e-6) {
                    $enter(!$across, $turn, $names[$i], $line, $at, $across ? new Point($turn, $line) : new Point($line, $turn));
                }
            }
            $turn = $across ? $dot->x : $dot->y;
            if ($turn > $low && $turn < $high && Math\abs($turn - $through) > 1e-6) {
                $enter(!$across, $turn, $across ? $dotX : $dotY, $line, $at, $across ? new Point($turn, $line) : new Point($line, $turn));
            }
        }

        return $found;
    }

    /**
     * @param list<list{bool, float, float, array{float, float}, ?int, Point, int, string}> $nodes
     *
     * @return list<Point> the bends from the node back to the dot
     */
    private function pathTo(array $nodes, int $at): array
    {
        $points = [];
        for ($node = $at; null !== $node; $node = $nodes[$node][4]) {
            $points[] = $nodes[$node][5];
        }

        return $points;
    }

    /**
     * @param list<Box> $names the tables' names, which the line may pass, breaking at each
     *
     * @return array<string, array{list<Point>, int}> by where the name sits in the margin, the line from there to the dot past the fewest names, then with the fewest bends, then the shortest, and how many names it passes
     */
    public function past(Point $dot, array $names): array
    {
        $boxes = [...$this->walls, ...$names];
        $xs = self::stops(Math\minva($this->room->x0, $this->edge), Math\maxva($this->room->x1, $this->edge), ...[...Vec\flat_map($boxes, static fn (Box $one): array => [$one->x0 - self::OFF, $one->x1 + self::OFF]), $dot->x, $this->edge]);
        $ys = self::stops($this->room->y0 - self::OFF, $this->room->y1 + self::OFF, ...[...Vec\flat_map($boxes, static fn (Box $one): array => [$one->y0 - self::OFF, $one->y1 + self::OFF]), ...$this->starts, $dot->y]);
        $nx = Iter\count($xs);
        $ny = Iter\count($ys);
        $steps = [$this->steps($names, true, $xs, $ys), $this->steps($names, false, $ys, $xs)];
        $column = Dict\flip(Vec\map($xs, self::key(...)));
        $rows = Dict\flip(Vec\map($ys, self::key(...)));
        $margin = $column[self::key($this->edge)];
        $from = $column[self::key($dot->x)] * $ny + $rows[self::key($dot->y)];

        $cost = [Vec\fill($nx * $ny, \INF), Vec\fill($nx * $ny, \INF)];
        $cost[0][$from] = 0.0;
        $cost[1][$from] = 0.0;
        $came = [];
        $ends = [];
        for ($bends = 0; $bends <= self::MOST_BENDS; ++$bends) {
            if ($bends > 0) {
                $cost = [$cost[1], $cost[0]];
                for ($y = 0; $y < $ny; ++$y) {
                    $cost[0][$margin * $ny + $y] = \INF;
                    $cost[1][$margin * $ny + $y] = \INF;
                }
            }
            [$cost[0], $across] = self::sweep($cost[0], $steps[0], $xs, $nx, $ny, $ny, 1);
            [$cost[1], $down] = self::sweep($cost[1], $steps[1], $ys, $ny, $nx, 1, $ny);
            $came[$bends] = [$across, $down];
            if (0 === $bends) {
                $came[0][0][$from] = self::START;
                $came[0][1][$from] = self::START;
            }
            $ends[$bends] = Vec\map(Vec\range(0, $ny - 1), static fn (int $y): float => $cost[0][$margin * $ny + $y]);
        }

        $found = [];
        foreach ($this->starts as $y) {
            $row = $rows[self::key($y)] ?? null;
            if (null === $row) {
                continue;
            }
            $chosen = null;
            foreach (Vec\range(0, self::MOST_BENDS) as $bends) {
                $at = $ends[$bends][$row];
                if (\INF !== $at && (null === $chosen || self::passed($at) < self::passed($ends[$chosen][$row]))) {
                    $chosen = $bends;
                }
            }
            if (null !== $chosen) {
                $found[self::key($y)] = [$this->walk($margin * $ny + $row, $chosen, $came, $xs, $ys, $dot), self::passed($ends[$chosen][$row])];
            }
        }

        return $found;
    }

    public static function key(float $at): string
    {
        return Str\format('%.3f', $at);
    }

    /** @return list<Point> */
    private function walk(int $at, int $bends, array $came, array $xs, array $ys, Point $dot): array
    {
        $ny = Iter\count($ys);
        $down = 0;
        $points = [new Point($xs[Math\div($at, $ny)], $ys[$at % $ny])];
        while ($bends >= 0) {
            $how = $came[$bends][$down][$at];
            if (self::BENT === $how) {
                $points[] = new Point($xs[Math\div($at, $ny)], $ys[$at % $ny]);
                --$bends;
                $down = 1 - $down;
                continue;
            }
            if (self::START === $how) {
                break;
            }
            $at += (self::AFTER === $how ? 1 : -1) * (0 === $down ? $ny : 1);
        }
        $points[] = $dot;

        $route = [];
        foreach ($points as $point) {
            $previous = Iter\last($route);
            if (null === $previous || !$previous->is($point)) {
                $route[] = $point;
            }
        }

        return $route;
    }

    private static function passed(float $cost): int
    {
        return (int) Math\floor($cost / self::NAME);
    }

    /** @return array{list<float>, string} */
    private static function sweep(array $cost, array $steps, array $stops, int $along, int $lines, int $stride, int $lineStride): array
    {
        /** @var list<float> $cost */
        /** @var array{list<int>, list<int>} $steps */
        /** @var list<float> $stops */
        $came = Str\repeat(self::BENT, Iter\count($cost));
        [$forward, $back] = $steps;
        for ($line = 0; $line < $lines; ++$line) {
            $base = $line * $lineStride;
            $first = $line * ($along - 1);
            for ($at = 1; $at < $along; ++$at) {
                $entered = $forward[$first + $at - 1];
                if ($entered < 0) {
                    continue;
                }
                $here = $base + $at * $stride;
                $through = $cost[$here - $stride] + $entered * self::NAME + $stops[$at] - $stops[$at - 1];
                if ($through < $cost[$here]) {
                    $cost[$here] = $through;
                    $came[$here] = self::BEFORE;
                }
            }
            for ($at = $along - 2; $at >= 0; --$at) {
                $entered = $back[$first + $at];
                if ($entered < 0) {
                    continue;
                }
                $here = $base + $at * $stride;
                $through = $cost[$here + $stride] + $entered * self::NAME + $stops[$at + 1] - $stops[$at];
                if ($through < $cost[$here]) {
                    $cost[$here] = $through;
                    $came[$here] = self::AFTER;
                }
            }
        }

        return [$cost, $came];
    }

    /** @return array{list<int>, list<int>} */
    private function steps(array $names, bool $across, array $stops, array $lines): array
    {
        /** @var list<Box> $names */
        /** @var list<float> $stops */
        /** @var list<float> $lines */
        $along = Iter\count($stops);
        $forward = Vec\fill(Iter\count($lines) * Math\maxva(0, $along - 1), 0);
        $back = $forward;
        $on = Vec\fill(Iter\count($lines), []);
        foreach ($names as $one) {
            [$low, $high, $from, $to] = $across ? [$one->y0, $one->y1, $one->x0, $one->x1] : [$one->x0, $one->x1, $one->y0, $one->y1];
            for ($line = self::firstAbove($lines, $low); $line < Iter\count($lines) && $lines[$line] < $high; ++$line) {
                $on[$line][] = [$from, $to];
            }
        }

        foreach ($lines as $line => $at) {
            $first = $line * ($along - 1);
            foreach ($on[$line] as [$from, $to]) {
                $step = self::firstAbove($stops, $from) - 1;
                if ($step >= 0 && $step < $along - 1) {
                    ++$forward[$first + $step];
                }
                $step = self::firstAbove($stops, $to, true) - 1;
                if ($step >= 0 && $step < $along - 1) {
                    ++$back[$first + $step];
                }
            }
            foreach ($this->blocked($across, $at) as [$from, $to]) {
                for ($step = Math\maxva(0, self::firstAbove($stops, $from) - 1); $step < $along - 1 && $stops[$step] < $to; ++$step) {
                    $forward[$first + $step] = -1;
                    $back[$first + $step] = -1;
                }
            }
        }

        return [$forward, $back];
    }

    /** @param list<float> $sorted */
    private static function firstAbove(array $sorted, float $at, bool $orAt = false): int
    {
        $low = 0;
        $high = Iter\count($sorted);
        while ($low < $high) {
            $middle = Math\div($low + $high, 2);
            if ($orAt ? $sorted[$middle] < $at : $sorted[$middle] <= $at) {
                $low = $middle + 1;
            } else {
                $high = $middle;
            }
        }

        return $low;
    }

    /** @return list<float> */
    private static function stops(float $low, float $high, float ...$values): array
    {
        $once = [];
        foreach ($values as $value) {
            if ($value >= $low && $value <= $high) {
                $once[self::key($value)] = $value;
            }
        }

        return Vec\sort(Vec\values($once));
    }

    /** @return ?array{float, float} the stretch of the line through $through that nothing blocks, null when something sits on it */
    private function free(bool $across, float $line, float $through): ?array
    {
        [$froms, $tos] = $this->merged($across, $line);
        $after = self::firstAbove($froms, $through);
        if ($after > 0 && $tos[$after - 1] >= $through) {
            return null;
        }

        return [$after > 0 ? $tos[$after - 1] : -\INF, $froms[$after] ?? \INF];
    }

    /** @return array{list<float>, list<float>} the blocked stretches along the line joined where they overlap, their starts and their ends in order */
    private function merged(bool $across, float $line): array
    {
        $key = ($across ? 'h' : 'v') . self::key($line);
        if (isset($this->merged[$key])) {
            return $this->merged[$key];
        }

        $froms = [];
        $tos = [];
        foreach (Vec\sort($this->blocked($across, $line), static fn (array $a, array $b): int => $a[0] <=> $b[0]) as [$from, $to]) {
            $last = Iter\count($tos) - 1;
            if ($last >= 0 && $from <= $tos[$last]) {
                $tos[$last] = Math\maxva($tos[$last], $to);
            } else {
                $froms[] = $from;
                $tos[] = $to;
            }
        }

        return $this->merged[$key] = [$froms, $tos];
    }

    /** @return list<array{float, float}> where the names sit along the line, and where it would come within APART of a drawn line, as stretches of x for a row or of y for a column */
    private function blocked(bool $across, float $line): array
    {
        $key = ($across ? 'h' : 'v') . self::key($line);
        if (isset($this->blocked[$key])) {
            return $this->blocked[$key];
        }

        $stretches = [];
        foreach ($this->walls as $one) {
            if ($across ? $one->y0 < $line && $line < $one->y1 : $one->x0 < $line && $line < $one->x1) {
                $stretches[] = $across ? [$one->x0, $one->x1] : [$one->y0, $one->y1];
            }
        }
        foreach ($this->drawn as $one) {
            [$a, $b, $c, $d] = $across ? [$one->from->y, $one->to->y, $one->from->x, $one->to->x] : [$one->from->x, $one->to->x, $one->from->y, $one->to->y];
            $low = $line - self::APART;
            $high = $line + self::APART;
            if (Math\maxva($a, $b) <= $low || Math\minva($a, $b) >= $high) {
                continue;
            }
            [$first, $last] = Math\abs($b - $a) < 1e-9 ? [0.0, 1.0] : [($low - $a) / ($b - $a), ($high - $a) / ($b - $a)];
            $from = $c + Math\maxva(0.0, Math\minva($first, $last)) * ($d - $c);
            $to = $c + Math\minva(1.0, Math\maxva($first, $last)) * ($d - $c);
            $stretches[] = [Math\minva($from, $to) - self::APART, Math\maxva($from, $to) + self::APART];
        }

        return $this->blocked[$key] = $stretches;
    }
}
