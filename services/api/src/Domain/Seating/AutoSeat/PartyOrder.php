<?php

declare(strict_types=1);

namespace App\Domain\Seating\AutoSeat;

use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** @phpstan-import-type Party from GroupSeatPlanner */
final class PartyOrder
{
    /**
     * The biggest group first, its biggest party first, list order breaking ties; parties in no group last.
     *
     * @param list<Party> $parties
     *
     * @return list<list<Party>>
     */
    public static function inGroups(array $parties): array
    {
        $keyed = Dict\group_by($parties, static fn (array $party): string => $party['group'] ?? '');
        $keys = Vec\keys($keyed);
        $size = static fn (array $group): int => Iter\reduce($group, static fn (int $sum, array $party): int => $sum + Iter\count($party['members']), 0);
        $named = Vec\sort(
            Vec\filter($keys, static fn (string $key): bool => '' !== $key),
            static fn (string $a, string $b): int => [-$size($keyed[$a]), Iter\search($keys, static fn (string $k): bool => $k === $a)] <=> [-$size($keyed[$b]), Iter\search($keys, static fn (string $k): bool => $k === $b)],
        );

        return Vec\map([...$named, ...Iter\contains_key($keyed, '') ? [''] : []], static fn (string $key): array => self::biggestFirst($keyed[$key]));
    }

    /**
     * @param list<Party> $group
     *
     * @return list<Party>
     */
    private static function biggestFirst(array $group): array
    {
        $numbered = Vec\map_with_key($group, static fn (int $at, array $party): array => ['at' => $at, 'party' => $party]);
        $sorted = Vec\sort($numbered, static fn (array $a, array $b): int => [-Iter\count($a['party']['members']), $a['at']] <=> [-Iter\count($b['party']['members']), $b['at']]);

        return Vec\map($sorted, static fn (array $one): array => $one['party']);
    }
}
