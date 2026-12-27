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
     * The largest party first, each in neighbouring chairs where there are any. Chairs this save empties are used last, so its Undo finds as many of them free as it can.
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
        $chairs = [];

        foreach ($sizes as $party => $size) {
            $untouched = Vec\filter($free, static fn (int $seat): bool => !Iter\contains($emptied, $seat));
            $taken = ChairRun::find($table, $untouched, $size)
                ?? ChairRun::find($table, $free, $size)
                ?? Vec\take([...$untouched, ...Vec\filter($free, static fn (int $seat): bool => Iter\contains($emptied, $seat))], Type\uint()->coerce($size));
            $chairs[$party] = $taken;
            $free = Vec\filter($free, static fn (int $seat): bool => !Iter\contains($taken, $seat));
        }

        return $chairs;
    }
}
