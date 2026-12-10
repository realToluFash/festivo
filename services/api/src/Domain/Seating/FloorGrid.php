<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use Psl\Iter;
use Psl\Math;
use Psl\Str;

/** @phpstan-import-type Box from FloorGeometry */
final readonly class FloorGrid
{
    public int $iLo;

    public int $iHi;

    public int $jLo;

    public int $jHi;

    /**
     * @param array<int, array{0: float, 1: float, 2: float, 3: float}> $columns by step from the start, in order: the body and placing x edges, where inside the room
     * @param array<int, array{0: float, 1: float, 2: float, 3: float}> $rows    the same for y, in order
     */
    public function __construct(
        private array $columns,
        private array $rows,
    ) {
        $this->iLo = Iter\first_key($columns) ?? 0;
        $this->iHi = Iter\last_key($columns) ?? 0;
        $this->jLo = Iter\first_key($rows) ?? 0;
        $this->jHi = Iter\last_key($rows) ?? 0;
    }

    public function cell(int $i, int $j): int
    {
        return ($i - $this->iLo) * ($this->jHi - $this->jLo + 1) + $j - $this->jLo;
    }

    /**
     * @param list<array{0: list<Box>, 1: int}> $clearings
     * @param 0|2                               $edges     the body's, or the placing box's
     */
    public function marked(array $clearings, int $edges): string
    {
        $marks = Str\repeat("\0", Math\maxva(0, $this->cell($this->iHi, $this->jHi) + 1));

        foreach ($clearings as [$spaces, $clearCm]) {
            foreach ($spaces as $space) {
                $across = self::near($this->columns, $edges, $space['x0'], $space['x1'], $clearCm);
                $down = self::near($this->rows, $edges, $space['y0'], $space['y1'], $clearCm);

                foreach ($across as $i) {
                    foreach ($down as $j) {
                        $marks[$this->cell($i, $j)] = "\1";
                    }
                }
            }
        }

        return $marks;
    }

    /**
     * @param array<int, array{0: float, 1: float, 2: float, 3: float}> $lines
     *
     * @return list<int>
     */
    private static function near(array $lines, int $edges, float $from, float $to, int $clearCm): array
    {
        $near = [];

        foreach ($lines as $step => $line) {
            if ($line[$edges] < $to + $clearCm && $from < $line[$edges + 1] + $clearCm) {
                $near[] = $step;
            }
        }

        return $near;
    }
}
