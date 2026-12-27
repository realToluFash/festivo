<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingTable;
use Psl\Iter;
use Psl\Vec;

/** Neighbouring chairs: a table's wrap past its last chair, a row's do not. */
final readonly class ChairRun
{
    /**
     * @param list<int> $free
     *
     * @return ?list<int> the first run of `$count` neighbouring free chairs, clockwise from the top
     */
    public static function find(SeatingTable|SeatingRow|SeatingSeat $place, array $free, int $count): ?array
    {
        $all = $place instanceof SeatingSeat ? 1 : $place->getSeats();

        if ($count < 1 || $count > $all) {
            return null;
        }

        foreach (Vec\range(1, $all) as $start) {
            $run = Vec\map(Vec\range(0, $count - 1), static fn (int $step): int => $place instanceof SeatingTable ? (($start - 1 + $step) % $all) + 1 : $start + $step);

            if (Iter\all($run, static fn (int $seat): bool => Iter\contains($free, $seat))) {
                return $run;
            }
        }

        return null;
    }

    /** @param list<int> $seats */
    public static function unbroken(SeatingTable|SeatingRow|SeatingSeat $place, array $seats): bool
    {
        if (Iter\count($seats) < 2) {
            return true;
        }

        $all = $place instanceof SeatingSeat ? 1 : $place->getSeats();

        foreach (Vec\range(1, Iter\count($seats) - 1) as $index) {
            $next = $seats[$index - 1] + 1;
            $next = $place instanceof SeatingTable && $next > $all ? 1 : $next;

            if ($seats[$index] !== $next) {
                return false;
            }
        }

        return true;
    }
}
