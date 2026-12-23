<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Rows;
use Closure;
use Psl\Iter;
use Psl\Math;
use Psl\Str;

/** A margin name's lines from one dot, searched breadth first by bends only as far as the rows asked for so far need: a row's line is the first the search reaches it by, so stopping there finds the line searching every row would. */
final class MarginSearch
{
    /** @var list<list{bool, float, float, array{float, float}, ?int, Point, int, string}> */
    private array $nodes = [];

    /** @var array<string, list<array{float, float}>> */
    private array $seen = [];

    /** @var array<string, list<Point>> */
    private array $found = [];

    private int $next = 0;

    private bool $over = false;

    private string $dotX;

    private string $dotY;

    /**
     * @param list<float>                                               $xs
     * @param list<string>                                              $xNames
     * @param Closure(bool, float, float, string): ?array{float, float} $free   the stretch of a line through a point that nothing blocks
     */
    public function __construct(
        private readonly Point $dot,
        private readonly Rows $rows,
        private readonly array $xs,
        private readonly array $xNames,
        private readonly Closure $free,
    ) {
        $this->dotX = 'v' . MarginLine::key($dot->x);
        $this->dotY = 'h' . MarginLine::key($dot->y);
        $this->enter(true, $dot->y, $this->dotY, $dot->x, null, $dot);
        $this->enter(false, $dot->x, $this->dotX, $dot->y, null, $dot);
    }

    /** @return ?list<Point> the line with the fewest bends from the row's edge to the dot, starting off along the row */
    public function to(string $row): ?array
    {
        while (!isset($this->found[$row])) {
            if (!$this->step()) {
                return null;
            }
        }

        return $this->found[$row];
    }

    /** @return array<string, list<Point>> by the row the name sits on, the line with the fewest bends from its edge to the dot */
    public function all(): array
    {
        do {
            $searching = $this->step();
        } while ($searching);

        return $this->found;
    }

    private function step(): bool
    {
        if ($this->over || $this->next >= Iter\count($this->nodes)) {
            $this->over = true;

            return false;
        }
        $at = $this->next++;
        [$across, $line, $through, [$low, $high], , , $depth, $named] = $this->nodes[$at];

        $row = Str\slice($named, 1);
        $edge = $across ? $this->rows->edges[$row] ?? null : null;
        if (null !== $edge && !isset($this->found[$row]) && ($edge < $through ? $low <= $edge : $high >= $edge)) {
            $this->found[$row] = [new Point($edge, $line), ...$this->pathTo($at)];
        }
        if (Iter\count($this->found) === Iter\count($this->rows->edges)) {
            $this->over = true;

            return false;
        }
        if ($depth > MarginLine::MOST_BENDS || ($across && MarginLine::MOST_BENDS === $depth)) {
            return true;
        }
        [$stops, $names] = match (true) {
            $across => [$this->xs, $this->xNames],
            MarginLine::MOST_BENDS === $depth => [$this->rows->lastYs, $this->rows->lastNames],
            default => [$this->rows->ys, $this->rows->yNames],
        };
        $count = Iter\count($stops);
        for ($i = MarginLine::firstAbove($stops, $low); $i < $count && $stops[$i] < $high; ++$i) {
            $turn = $stops[$i];
            $key = $names[$i];
            if ($turn - $through <= 1e-6 && $through - $turn <= 1e-6) {
                continue;
            }
            foreach ($this->seen[$key] ?? [] as [$from, $to]) {
                if ($line > $from && $line < $to) {
                    continue 2;
                }
            }
            $free = ($this->free)(!$across, $turn, $line, $key);
            if (null !== $free) {
                $this->seen[$key][] = $free;
                $this->nodes[] = [!$across, $turn, $line, $free, $at, $across ? new Point($turn, $line) : new Point($line, $turn), $depth + 1, $key];
            }
        }
        $turn = $across ? $this->dot->x : $this->dot->y;
        if ($turn > $low && $turn < $high && Math\abs($turn - $through) > 1e-6) {
            $this->enter(!$across, $turn, $across ? $this->dotX : $this->dotY, $line, $at, $across ? new Point($turn, $line) : new Point($line, $turn));
        }

        return true;
    }

    private function enter(bool $across, float $line, string $named, float $through, ?int $parent, Point $at): void
    {
        foreach ($this->seen[$named] ?? [] as [$low, $high]) {
            if ($through > $low && $through < $high) {
                return;
            }
        }
        $free = ($this->free)($across, $line, $through, $named);
        if (null === $free) {
            return;
        }
        $this->seen[$named][] = $free;
        $this->nodes[] = [$across, $line, $through, $free, $parent, $at, null === $parent ? 1 : $this->nodes[$parent][6] + 1, $named];
    }

    /** @return list<Point> the bends from the node back to the dot */
    private function pathTo(int $at): array
    {
        $points = [];
        for ($node = $at; null !== $node; $node = $this->nodes[$node][4]) {
            $points[] = $this->nodes[$node][5];
        }

        return $points;
    }
}
