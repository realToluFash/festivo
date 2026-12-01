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
use SplPriorityQueue;

/** The route of a margin name's line to its dot: straight runs and right-angle bends, at most four, from the margin at $edge, in points from the room's inside top-left. */
final class MarginLine
{
    public const int MOST_BENDS = 4;

    private const float OFF = 0.5;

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
        $xs = self::stops(Math\minva($this->room->x0, $this->edge), Math\maxva($this->room->x1, $this->edge), ...[...Vec\flat_map([...$this->walls, ...$names], static fn (Box $one): array => [$one->x0 - self::OFF, $one->x1 + self::OFF]), $dot->x, $this->edge]);
        $ys = self::stops($this->room->y0 - self::OFF, $this->room->y1 + self::OFF, ...[...Vec\flat_map([...$this->walls, ...$names], static fn (Box $one): array => [$one->y0 - self::OFF, $one->y1 + self::OFF]), ...$this->starts, $dot->y]);
        $column = Dict\flip(Vec\map($xs, self::key(...)));
        $row = Dict\flip(Vec\map($ys, self::key(...)));
        $lines = [
            Vec\map($ys, fn (float $y): array => [$this->blocked(true, $y), self::along($names, true, $y)]),
            Vec\map($xs, fn (float $x): array => [$this->blocked(false, $x), self::along($names, false, $x)]),
        ];
        $ny = Iter\count($ys);
        $state = static fn (int $i, int $j, int $o, int $bends): int => (($i * $ny + $j) * 2 + $o) * (self::MOST_BENDS + 1) + $bends;
        $margin = $column[self::key($this->edge)];
        $best = [];
        $back = [];
        $done = [];
        $queue = new SplPriorityQueue();
        $reach = static function (int $to, int $passed, float $length, ?int $from) use (&$best, &$back, $queue): void {
            $known = $best[$to] ?? null;
            if (null === $known || $passed < $known[0] || ($passed === $known[0] && $length < $known[1] - 1e-9)) {
                $best[$to] = [$passed, $length];
                $back[$to] = $from;
                $queue->insert($to, -($passed * 1e6 + $length));
            }
        };
        foreach ([0, 1] as $o) {
            $reach($state($column[self::key($dot->x)], $row[self::key($dot->y)], $o, 0), 0, 0.0, null);
        }

        while (!$queue->isEmpty()) {
            $at = (int) $queue->extract();
            if (isset($done[$at])) {
                continue;
            }
            $done[$at] = true;
            [$passed, $length] = $best[$at];
            $bends = $at % (self::MOST_BENDS + 1);
            $o = Math\div($at, self::MOST_BENDS + 1) % 2;
            $node = Math\div($at, 2 * (self::MOST_BENDS + 1));
            [$i, $j] = [Math\div($node, $ny), $node % $ny];

            if ($bends < self::MOST_BENDS && $i !== $margin) {
                $reach($state($i, $j, 1 - $o, $bends + 1), $passed, $length, $at);
            }
            [$stops, $here, $line] = 0 === $o ? [$xs, $i, $lines[0][$j]] : [$ys, $j, $lines[1][$i]];
            foreach ([-1, 1] as $step) {
                $next = $stops[$here + $step] ?? null;
                if (null === $next || self::hits($line[0], $stops[$here], $next)) {
                    continue;
                }
                $reach(0 === $o ? $state($here + $step, $j, $o, $bends) : $state($i, $here + $step, $o, $bends), $passed + self::enters($line[1], $stops[$here], $next), $length + Math\abs($next - $stops[$here]), $at);
            }
        }

        $found = [];
        foreach ($this->starts as $y) {
            $chosen = null;
            foreach (Vec\range(0, self::MOST_BENDS) as $bends) {
                $end = $state($margin, $row[self::key($y)], 0, $bends);
                if (isset($best[$end]) && (null === $chosen || $best[$end][0] < $best[$chosen][0])) {
                    $chosen = $end;
                }
            }
            if (null !== $chosen) {
                $found[self::key($y)] = [$this->walk($chosen, $back, $xs, $ys, $dot), $best[$chosen][0]];
            }
        }

        return $found;
    }

    public static function key(float $at): string
    {
        return Str\format('%.3f', $at);
    }

    /** @return list<Point> */
    private function walk(int $end, array $back, array $xs, array $ys, Point $dot): array
    {
        $ny = Iter\count($ys);
        $points = [];
        $last = null;
        for ($at = $end; null !== $at; $at = $back[$at] ?? null) {
            $node = Math\div($at, 2 * (self::MOST_BENDS + 1));
            $here = new Point($xs[Math\div($node, $ny)], $ys[$node % $ny]);
            $turns = null !== $last && Math\div($last, self::MOST_BENDS + 1) % 2 !== Math\div($at, self::MOST_BENDS + 1) % 2;
            if ([] === $points || $turns) {
                $points[] = $here;
            }
            $last = $at;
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

    private static function along(array $boxes, bool $across, float $line): array
    {
        return Vec\map(
            Vec\filter($boxes, static fn (Box $one): bool => $across ? $one->y0 < $line && $line < $one->y1 : $one->x0 < $line && $line < $one->x1),
            static fn (Box $one): array => $across ? [$one->x0, $one->x1] : [$one->y0, $one->y1],
        );
    }

    private static function hits(array $stretches, float $from, float $to): bool
    {
        [$low, $high] = [Math\minva($from, $to), Math\maxva($from, $to)];

        return Iter\any($stretches, static fn (array $one): bool => $one[0] < $high && $low < $one[1]);
    }

    private static function enters(array $stretches, float $from, float $to): int
    {
        return Iter\count(Vec\filter($stretches, static fn (array $one): bool => self::hits([$one], $from, $to) && !($one[0] < $from && $from < $one[1])));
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
