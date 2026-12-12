<?php

declare(strict_types=1);

namespace App\Tests\Fixtures;

use App\Domain\Seating\AutoSeat\GroupSeatPlanner;
use Psl\Vec;

/**
 * @phpstan-import-type Table from GroupSeatPlanner
 * @phpstan-import-type Party from GroupSeatPlanner
 */
final class AutoSeatFloor
{
    /**
     * @param list<int>    $free
     * @param list<string> $seated
     * @param list<int>    $wheelchair
     *
     * @return Table
     */
    public static function table(string $id, int $seats, ?array $free = null, array $seated = [], bool $nearExit = false, array $wheelchair = [], bool $wraps = true): array
    {
        return ['id' => $id, 'free' => $free ?? Vec\range(1, $seats), 'seats' => $seats, 'wraps' => $wraps, 'wheelchair' => $wheelchair, 'nearExit' => $nearExit, 'seated' => $seated];
    }

    /**
     * @param list<string> $apart
     * @param list<string> $together
     * @param list<string> $wheelchair
     *
     * @return Party
     */
    public static function party(string $lead, int $size, ?string $group = null, array $apart = [], array $together = [], bool $exit = false, array $wheelchair = []): array
    {
        $members = [$lead, ...Vec\map($size > 1 ? Vec\range(1, $size - 1) : [], static fn (int $n): string => $lead . '+' . $n)];

        return ['lead' => $lead, 'members' => $members, 'group' => $group, 'apart' => $apart, 'together' => $together, 'exit' => $exit, 'wheelchair' => $wheelchair];
    }

    /** @return array{list<Table>, list<Party>} about `$guests` guests in parties of one to four, in six groups, with notes, at `$tables` tables of ten */
    public static function wedding(int $guests, int $tables): array
    {
        $parties = [];
        $count = 0;
        $n = 0;

        while ($count < $guests) {
            $size = [1, 2, 2, 3, 4, 1, 2][$n % 7];
            $parties[] = self::party('g' . $n, $size, group: 0 === $n % 7 ? null : 'group' . ($n % 6), apart: 0 === $n % 11 ? ['g' . ($n + 1)] : [], together: 0 === $n % 13 ? ['g' . ($n + 2)] : [], exit: 0 === $n % 17);
            $count += $size;
            ++$n;
        }

        return [Vec\map(Vec\range(1, $tables), static fn (int $t): array => self::table('t' . $t, 10, nearExit: 0 === $t % 5)), $parties];
    }
}
