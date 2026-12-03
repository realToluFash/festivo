<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Rows;
use App\Domain\Seating\Print\Model\Segment;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

/** The route of a margin name's line to its dot: straight runs and right-angle bends, at most four, from the margin's edge, in points from the room's inside top-left. */
final class MarginLine
{
    public const int MOST_BENDS = 4;

    /** How close a line may come to another line or its dot, in points: the dot's 1.6 pt radius and both strokes' halves, rounded up. */
    public const float APART = 2.5;

    private const float OFF = 0.5;

    private const float NAME = 1e9;

    private const float CROSS = 1e5;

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

    /** @var list<string> */
    private array $xNames;

    private ?Rows $rowsFor = null;

    /**
     * @param list<Box>     $walls what no line may pass: every name, or only the features' names when the line may break at a table's
     * @param list<Segment> $drawn the lines already drawn: a clear line keeps APART from each, a line past names may cross one straight over
     */
    public function __construct(
        private readonly array $walls,
        private readonly array $drawn,
        private readonly Box $room,
    ) {
        $this->xs = self::stops(
            $room->x0,
            $room->x1,
            ...Vec\flat_map($walls, static fn (Box $one): array => [$one->x0 - self::OFF, $one->x1 + self::OFF]),
        );
        $this->xNames = Vec\map($this->xs, static fn (float $x): string => 'v' . self::key($x));
    }

    /**
     * @param list<array{float, float}> $starts where the name may sit in the margin, each its row and the margin's edge its line leaves from
     *
     * @return array<string, list<Point>> by the row the name sits on, the line with the fewest bends from its edge to the dot, starting off along the name's row
     */
    public function from(Point $dot, array $starts): array
    {
        $known = $this->rowsFor;
        $same = null !== $known && $known->starts === $starts;
        if (null === $known || !$same) {
            $ys = self::stops(
                $this->room->y0 - self::OFF,
                $this->room->y1 + self::OFF,
                ...[...Vec\flat_map($this->walls, static fn (Box $one): array => [$one->y0 - self::OFF, $one->y1 + self::OFF]), ...Vec\map($starts, static fn (array $start): float => $start[0])],
            );
            $last = Vec\sort(Vec\map($starts, static fn (array $start): float => $start[0]));
            $named = static fn (float $y): string => 'h' . self::key($y);
            $known = new Rows($starts, $ys, Vec\map($ys, $named), $last, Vec\map($last, $named), Dict\from_entries(Vec\map($starts, static fn (array $start): array => [self::key($start[0]), $start[1]])));
            $this->rowsFor = $known;
        }
        $ys = $known->ys;
        $yNames = $known->yNames;
        $lastYs = $known->lastYs;
        $lastNames = $known->lastNames;
        $rows = $known->edges;
        $found = [];
        $seen = [];
        $nodes = [];
        $enter = function (bool $across, float $line, string $named, float $through, ?int $parent, Point $at) use (&$nodes, &$seen): void {
            foreach ($seen[$named] ?? [] as [$low, $high]) {
                if ($through > $low && $through < $high) {
                    return;
                }
            }
            $free = $this->free($across, $line, $through, $named);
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
            $edge = $across ? $rows[$row] ?? null : null;
            if (null !== $edge && !isset($found[$row]) && ($edge < $through ? $low <= $edge : $high >= $edge)) {
                $found[$row] = [new Point($edge, $line), ...$this->pathTo($nodes, $at)];
            }
            if (Iter\count($found) === Iter\count($rows)) {
                break;
            }
            if ($depth > self::MOST_BENDS || ($across && self::MOST_BENDS === $depth)) {
                continue;
            }
            [$stops, $names] = match (true) {
                $across => [$this->xs, $this->xNames],
                self::MOST_BENDS === $depth => [$lastYs, $lastNames],
                default => [$ys, $yNames],
            };
            $count = Iter\count($stops);
            for ($i = self::firstAbove($stops, $low); $i < $count && $stops[$i] < $high; ++$i) {
                $turn = $stops[$i];
                $key = $names[$i];
                if ($turn - $through <= 1e-6 && $through - $turn <= 1e-6) {
                    continue;
                }
                foreach ($seen[$key] ?? [] as [$from, $to]) {
                    if ($line > $from && $line < $to) {
                        continue 2;
                    }
                }
                $free = $this->free(!$across, $turn, $line, $key);
                if (null !== $free) {
                    $seen[$key][] = $free;
                    $nodes[] = [!$across, $turn, $line, $free, $at, $across ? new Point($turn, $line) : new Point($line, $turn), $depth + 1, $key];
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
     * @param list<Box>                 $names  the tables' names, which the line may pass, breaking at each
     * @param list<array{float, float}> $starts where the name may sit in the margin, each its row and the margin's edge its line leaves from
     *
     * @return array<int, array{list<Point>, int, int}> by the start's place in $starts, the line from its edge to the dot past the fewest names, then crossing the fewest drawn lines, then with the fewest bends, then the shortest; how many names it passes, and how many lines it crosses
     */
    public function past(Point $dot, array $names, array $starts): array
    {
        $boxes = [...$this->walls, ...$names];
        $edges = Vec\map($starts, static fn (array $start): float => $start[1]);
        $round = Vec\map($this->drawn, static fn (Segment $one): Box => new Box(Math\minva($one->from->x, $one->to->x), Math\minva($one->from->y, $one->to->y), Math\maxva($one->from->x, $one->to->x), Math\maxva($one->from->y, $one->to->y))->grown(self::APART + self::OFF));
        $xs = self::stops(Math\min([$this->room->x0, ...$edges]), Math\max([$this->room->x1, ...$edges]), ...[...Vec\flat_map([...$boxes, ...$round], static fn (Box $one): array => [$one->x0 - self::OFF, $one->x1 + self::OFF]), $dot->x, ...$edges]);
        $ys = self::stops($this->room->y0 - self::OFF, $this->room->y1 + self::OFF, ...[...Vec\flat_map([...$boxes, ...$round], static fn (Box $one): array => [$one->y0 - self::OFF, $one->y1 + self::OFF]), ...Vec\map($starts, static fn (array $start): float => $start[0]), $dot->y]);
        $nx = Iter\count($xs);
        $ny = Iter\count($ys);
        $steps = [$this->steps($names, true, $xs, $ys), $this->steps($names, false, $ys, $xs)];
        $column = Dict\flip(Vec\map($xs, self::key(...)));
        $rows = Dict\flip(Vec\map($ys, self::key(...)));
        $margins = Vec\unique(Vec\map($edges, static fn (float $edge): int => $column[self::key($edge)]));
        $at = Vec\map($starts, static fn (array $start): int => $column[self::key($start[1])] * $ny + $rows[self::key($start[0])]);
        $from = $column[self::key($dot->x)] * $ny + $rows[self::key($dot->y)];

        $cost = [Vec\fill($nx * $ny, \INF), Vec\fill($nx * $ny, \INF)];
        $cost[0][$from] = 0.0;
        $cost[1][$from] = 0.0;
        $came = [];
        $ends = [];
        for ($bends = 0; $bends <= self::MOST_BENDS; ++$bends) {
            if ($bends > 0) {
                $cost = [$cost[1], $cost[0]];
                foreach ($margins as $margin) {
                    for ($y = 0; $y < $ny; ++$y) {
                        $cost[0][$margin * $ny + $y] = \INF;
                        $cost[1][$margin * $ny + $y] = \INF;
                    }
                }
            }
            [$cost[0], $across] = self::sweep($cost[0], $steps[0], $xs, $nx, $ny, $ny, 1);
            [$cost[1], $down] = self::sweep($cost[1], $steps[1], $ys, $ny, $nx, 1, $ny);
            $came[$bends] = [$across, $down];
            if (0 === $bends) {
                $came[0][0][$from] = self::START;
                $came[0][1][$from] = self::START;
            }
            $ends[$bends] = Vec\map($at, static fn (int $cell): float => $cost[0][$cell]);
        }

        $found = [];
        foreach (Vec\keys($starts) as $index) {
            $chosen = null;
            foreach (Vec\range(0, self::MOST_BENDS) as $bends) {
                $spent = $ends[$bends][$index];
                if (\INF !== $spent && (null === $chosen || self::rank($spent) < self::rank($ends[$chosen][$index]))) {
                    $chosen = $bends;
                }
            }
            if (null !== $chosen) {
                $spent = $ends[$chosen][$index];
                $found[$index] = [$this->walk($at[$index], $chosen, $came, $xs, $ys, $dot), (int) Math\floor($spent / self::NAME), (int) Math\floor(\fmod($spent, self::NAME) / self::CROSS)];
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

    private static function rank(float $cost): float
    {
        return Math\floor($cost / self::CROSS);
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
                $through = $cost[$here - $stride] + $entered + $stops[$at] - $stops[$at - 1];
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
                $through = $cost[$here + $stride] + $entered + $stops[$at + 1] - $stops[$at];
                if ($through < $cost[$here]) {
                    $cost[$here] = $through;
                    $came[$here] = self::AFTER;
                }
            }
        }

        return [$cost, $came];
    }

    /** @return array{list<float>, list<float>} what each step along each line costs going forward and going back: NAME for each name it enters, CROSS for each drawn line it crosses, -1 where it may not go */
    private function steps(array $names, bool $across, array $stops, array $lines): array
    {
        /** @var list<Box> $names */
        /** @var list<float> $stops */
        /** @var list<float> $lines */
        $along = Iter\count($stops);
        $forward = Vec\fill(Iter\count($lines) * Math\maxva(0, $along - 1), 0.0);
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
                    $forward[$first + $step] += self::NAME;
                }
                $step = self::firstAbove($stops, $to, true) - 1;
                if ($step >= 0 && $step < $along - 1) {
                    $back[$first + $step] += self::NAME;
                }
            }
            [$blocks, $crossings] = $this->hurdles($across, $at);
            foreach ($crossings as $crossing) {
                $step = self::firstAbove($stops, $crossing) - 1;
                if ($step >= 0 && $step < $along - 1) {
                    $forward[$first + $step] += self::CROSS;
                    $back[$first + $step] += self::CROSS;
                }
            }
            foreach ($blocks as [$from, $to]) {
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
    private function free(bool $across, float $line, float $through, string $key): ?array
    {
        [$froms, $tos] = $this->merged[$key] ?? $this->merged($across, $line, $key);
        $after = self::firstAbove($froms, $through);
        if ($after > 0 && $tos[$after - 1] >= $through) {
            return null;
        }

        return [$after > 0 ? $tos[$after - 1] : -\INF, $froms[$after] ?? \INF];
    }

    /** @return array{list<float>, list<float>} the blocked stretches along the line joined where they overlap, their starts and their ends in order */
    private function merged(bool $across, float $line, string $key): array
    {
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

        return $this->blocked[$key] = [...$this->wallsOn($across, $line), ...Vec\filter_nulls(Vec\map($this->drawn, fn (Segment $one): ?array => $this->near($one, $across, $line)))];
    }

    /** @return array{list<array{float, float}>, list<float>} for a line that may cross the drawn lines: where it may not go along it, and where it crosses one straight over, at a right angle and further than APART from both its ends */
    private function hurdles(bool $across, float $line): array
    {
        $blocks = $this->wallsOn($across, $line);
        $crossings = [];
        foreach ($this->drawn as $one) {
            [$a, $b, $c, $d] = $across ? [$one->from->y, $one->to->y, $one->from->x, $one->to->x] : [$one->from->x, $one->to->x, $one->from->y, $one->to->y];
            if (Math\abs($d - $c) < 1e-9 && Math\minva($a, $b) + self::APART < $line && $line < Math\maxva($a, $b) - self::APART) {
                $crossings[] = $c;
                continue;
            }
            $near = $this->near($one, $across, $line);
            if (null !== $near) {
                $blocks[] = $near;
            }
        }

        return [$blocks, $crossings];
    }

    /** @return list<array{float, float}> */
    private function wallsOn(bool $across, float $line): array
    {
        $stretches = [];
        foreach ($this->walls as $one) {
            if ($across ? $one->y0 < $line && $line < $one->y1 : $one->x0 < $line && $line < $one->x1) {
                $stretches[] = $across ? [$one->x0, $one->x1] : [$one->y0, $one->y1];
            }
        }

        return $stretches;
    }

    /** @return ?array{float, float} where along the line it would come within APART of the drawn one */
    private function near(Segment $one, bool $across, float $line): ?array
    {
        [$a, $b, $c, $d] = $across ? [$one->from->y, $one->to->y, $one->from->x, $one->to->x] : [$one->from->x, $one->to->x, $one->from->y, $one->to->y];
        $low = $line - self::APART;
        $high = $line + self::APART;
        if (Math\maxva($a, $b) <= $low || Math\minva($a, $b) >= $high) {
            return null;
        }
        [$first, $last] = Math\abs($b - $a) < 1e-9 ? [0.0, 1.0] : [($low - $a) / ($b - $a), ($high - $a) / ($b - $a)];
        $from = $c + Math\maxva(0.0, Math\minva($first, $last)) * ($d - $c);
        $to = $c + Math\minva(1.0, Math\maxva($first, $last)) * ($d - $c);

        return [Math\minva($from, $to) - self::APART, Math\maxva($from, $to) + self::APART];
    }
}
