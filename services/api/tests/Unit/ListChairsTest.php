<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Seating\PastedList\ListChairs;
use App\Entity\SeatingTable;
use App\Enum\TableShape;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use ReflectionClass;

final class ListChairsTest extends TestCase
{
    /**
     * @param list<int>                $free
     * @param list<int>                $emptied
     * @param array<string, int>       $sizes
     * @param array<string, list<int>> $expected
     */
    #[Test]
    #[DataProvider('shares')]
    public function eachPartySitsTogetherWhereThereIsRoom(array $free, array $emptied, array $sizes, array $expected): void
    {
        self::assertEquals($expected, ListChairs::share(self::tableOf(8), $free, $emptied, $sizes));
    }

    /** @return iterable<string, array{list<int>, list<int>, array<string, int>, array<string, list<int>>}> */
    public static function shares(): iterable
    {
        yield 'the largest party first' => [[1, 3, 4, 5], [], ['one' => 1, 'three' => 3], ['three' => [3, 4, 5], 'one' => [1]]];
        yield 'a run past the last chair' => [[1, 2, 8], [], ['three' => 3], ['three' => [8, 1, 2]]];
        yield 'emptied chairs last' => [[1, 2, 3, 4], [1, 2], ['two' => 2], ['two' => [3, 4]]];
        yield 'together in an emptied chair rather than apart' => [[1, 3, 4], [4], ['two' => 2], ['two' => [3, 4]]];
        yield 'an emptied chair sooner than a party apart' => [[1, 2, 3, 4, 5, 6, 7, 8], [1, 2, 3, 4, 5, 8], ['a' => 4, 'b' => 2, 'c' => 2], ['a' => [1, 2, 3, 4], 'b' => [5, 6], 'c' => [7, 8]]];
        yield 'every party together around a kept chair' => [[1, 2, 3, 4, 6, 7, 8], [], ['a' => 3, 'b' => 2, 'c' => 2], ['a' => [6, 7, 8], 'b' => [1, 2], 'c' => [3, 4]]];
        yield 'the shortest run that fits' => [[1, 2, 3, 5, 6], [], ['two' => 2], ['two' => [5, 6]]];
        yield 'apart when no chairs neighbour' => [[1, 3, 5], [1], ['two' => 2], ['two' => [3, 5]]];
    }

    private static function tableOf(int $seats): SeatingTable
    {
        $table = new ReflectionClass(SeatingTable::class)->newInstanceWithoutConstructor();
        $table->lay(TableShape::Round, $seats, 180, 180, 0, 0, []);

        return $table;
    }
}
