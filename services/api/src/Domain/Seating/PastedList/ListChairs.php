<?php

declare(strict_types=1);

namespace App\Domain\Seating\PastedList;

use App\Domain\Seating\ChairRun;
use App\Entity\SeatingTable;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;

/** Which chairs the parties a pasted list brings to one table take (sc-214481). */
final readonly class ListChairs
{
    /**
     * The largest party first, each in neighbouring chairs where there are any. Chairs this save empties are used last, so its Undo finds as many of them free as it can, unless that leaves more parties apart.
     *
     * @param list<int>          $free    the table's usable chairs nobody keeps, the emptied ones among them
     * @param list<int>          $emptied
     * @param array<string, int> $sizes   by party; together no more than `$free`
     *
     * @return array<string, list<int>> by party
     */
    public static function share(SeatingTable $table, array $free, array $emptied, array $sizes): array
    {
        \arsort($sizes);
        $emptiedLast = self::fill($table, $free, $emptied, $sizes);
        $inOrder = self::fill($table, $free, [], $sizes);

        return self::partiesApart($table, $inOrder) < self::partiesApart($table, $emptiedLast) ? $inOrder : $emptiedLast;
    }

    /**
     * @param list<int>          $free
     * @param list<int>          $last
     * @param array<string, int> $sizes
     *
     * @return array<string, list<int>>
     */
    private static function fill(SeatingTable $table, array $free, array $last, array $sizes): array
    {
        $chairs = [];

        foreach ($sizes as $party => $size) {
            $first = Vec\filter($free, static fn (int $seat): bool => !Iter\contains($last, $seat));
            $taken = ChairRun::find($table, $first, $size)
                ?? ChairRun::find($table, $free, $size)
                ?? Vec\take([...$first, ...Vec\filter($free, static fn (int $seat): bool => Iter\contains($last, $seat))], Type\uint()->coerce($size));
            $chairs[$party] = $taken;
            $free = Vec\filter($free, static fn (int $seat): bool => !Iter\contains($taken, $seat));
        }

        return $chairs;
    }

    /** @param array<string, list<int>> $chairs by party */
    private static function partiesApart(SeatingTable $table, array $chairs): int
    {
        return Iter\count(Vec\filter($chairs, static fn (array $seats): bool => !ChairRun::unbroken($table, $seats)));
    }
}
