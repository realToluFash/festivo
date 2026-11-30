<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Box;
use App\Domain\Seating\Print\Model\Point;
use App\Domain\Seating\Print\Model\Segment;
use Psl\Iter;
use Psl\Math;
use Psl\Str;
use Psl\Vec;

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
        Box $room,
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

    public static function key(float $at): string
    {
        return Str\format('%.3f', $at);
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
