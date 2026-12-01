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

    private const float OFF = 0.5;

    private const float NAME = 1e6;

    private const string START = 's';

    private const string BEFORE = 'b';

    private const string AFTER = 'a';

    private const string BENT = 't';

    /** @var array<string, list<array{float, float}>> */
    private array $blocked = [];

    /** @var list<float> */
    private array $xs;

    /** @var list<float> */
    private array $ys;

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
    }

    /** @return array<string, list<Point>> by where the name sits in the margin, the line with the fewest bends from there to the dot, starting off along the name's row */
    public function from(Point $dot): array
    {
        $starts = [];
        foreach ($this->starts as $y) {
            $starts[self::key($y)] = true;
        }
        $xs = [...$this->xs, $dot->x];
        $ys = [...$this->ys, $dot->y];
        $found = [];
        $seen = [];
        $queue = [[true, $dot->y, $dot->x, [$dot]], [false, $dot->x, $dot->y, [$dot]]];

        for ($at = 0; $at < Iter\count($queue); ++$at) {
            [$across, $line, $through, $path] = $queue[$at];
            $free = $this->free($across, $line, $through);
            if (null === $free) {
                continue;
            }
            [$low, $high] = $free;
            $key = ($across ? 'h' : 'v') . self::key($line) . '|' . self::key($low);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;

            if ($across && isset($starts[self::key($line)]) && !isset($found[self::key($line)])
                && ($this->edge < $through ? $low <= $this->edge : $high >= $this->edge)) {
                $found[self::key($line)] = Vec\reverse([...$path, new Point($this->edge, $line)]);
            }
            if (Iter\count($path) > self::MOST_BENDS) {
                continue;
            }
            foreach ($across ? $xs : $ys as $turn) {
                if ($turn > $low && $turn < $high && Math\abs($turn - $through) > 1e-6) {
                    $queue[] = [!$across, $turn, $line, [...$path, $across ? new Point($turn, $line) : new Point($line, $turn)]];
                }
            }
        }

        return $found;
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

    /**
     * @param list<float>                 $cost
     * @param array{list<int>, list<int>} $steps by line, then by stop, how many names a step forward and back enters, -1 where it may not go
     * @param list<float>                 $stops where a line along may turn
     *
     * @return array{list<float>, string} by point, the cheapest way there moving along the lines too, and how it arrived
     */
    private static function sweep(array $cost, array $steps, array $stops, int $along, int $lines, int $stride, int $lineStride): array
    {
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

    /**
     * @param list<Box>   $names
     * @param list<float> $stops
     * @param list<float> $lines
     *
     * @return array{list<int>, list<int>} by line, then by stop, how many names the step to the next stop enters, then the step back, -1 where a wall or a drawn line sits
     */
    private function steps(array $names, bool $across, array $stops, array $lines): array
    {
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
        $low = -\INF;
        $high = \INF;
        foreach ($this->blocked($across, $line) as [$from, $to]) {
            if ($from < $through && $through < $to || $from === $through || $to === $through) {
                return null;
            }
            if ($to < $through) {
                $low = Math\maxva($low, $to);
            } else {
                $high = Math\minva($high, $from);
            }
        }

        return [$low, $high];
    }

    /** @return list<array{float, float}> where the names and the drawn lines sit along the line, as stretches of x for a row or of y for a column */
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
            if (Math\abs($a - $line) < 1e-6 && Math\abs($b - $line) < 1e-6) {
                $stretches[] = [Math\minva($c, $d) - self::OFF, Math\maxva($c, $d) + self::OFF];
            } elseif (($a - $line) * ($b - $line) < 0) {
                $at = $c + ($d - $c) * ($line - $a) / ($b - $a);
                $stretches[] = [$at - self::OFF, $at + self::OFF];
            }
        }

        return $this->blocked[$key] = $stretches;
    }
}
