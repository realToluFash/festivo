<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Box;
use Closure;
use Psl\Math;

/**
 * Things on the paper filed by the 16 pt squares they reach, so a check reads only what is near.
 *
 * @template T of object
 */
final class Grid
{
    private const float CELL = 16.0;

    /** @var array<int, list<T>> */
    private array $cells = [];

    /** @param T $one */
    public function add(Box $box, object $one): void
    {
        foreach (self::cellsOf($box) as $cell) {
            $this->cells[$cell][] = $one;
        }
    }

    /** @return array<int, T> by object id, each once */
    public function near(Box $box): array
    {
        $out = [];
        foreach (self::cellsOf($box) as $cell) {
            foreach ($this->cells[$cell] ?? [] as $one) {
                $out[\spl_object_id($one)] = $one;
            }
        }

        return $out;
    }

    /**
     * @param Closure(T): bool $test
     *
     * @return T|null the first thing near the box that passes, in near()'s order, without collecting the rest
     */
    public function first(Box $box, Closure $test): ?object
    {
        $i1 = (int) Math\floor($box->x1 / self::CELL);
        $j1 = (int) Math\floor($box->y1 / self::CELL);
        for ($i = (int) Math\floor($box->x0 / self::CELL); $i <= $i1; ++$i) {
            for ($j = (int) Math\floor($box->y0 / self::CELL); $j <= $j1; ++$j) {
                foreach ($this->cells[($i << 20) + $j] ?? [] as $one) {
                    if ($test($one)) {
                        return $one;
                    }
                }
            }
        }

        return null;
    }

    /** @return list<int> */
    private static function cellsOf(Box $box): array
    {
        $out = [];
        $i1 = (int) Math\floor($box->x1 / self::CELL);
        $j1 = (int) Math\floor($box->y1 / self::CELL);
        for ($i = (int) Math\floor($box->x0 / self::CELL); $i <= $i1; ++$i) {
            for ($j = (int) Math\floor($box->y0 / self::CELL); $j <= $j1; ++$j) {
                $out[] = ($i << 20) + $j;
            }
        }

        return $out;
    }
}
