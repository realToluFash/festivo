<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Service\Model\ServingTable;
use Collator;
use Psl\Dict;
use Psl\Vec;

/** A section's queue as places (sc-36033): its starting order, and a kept order fitted to the places the section has now. */
final class QueuePlaces
{
    private const array KINDS = ['table' => 0, 'row' => 1, 'block' => 2];

    /**
     * @param list<ServingTable> $tables
     *
     * @return list<ServingTable>
     */
    public static function startingOrder(array $tables): array
    {
        $collator = new Collator('root');
        $collator->setAttribute(Collator::NUMERIC_COLLATION, Collator::ON);
        $at = Dict\flip(self::keys($tables));

        return Vec\sort($tables, static fn (ServingTable $a, ServingTable $b): int => self::KINDS[$a->kind] <=> self::KINDS[$b->kind]
            ?: ('block' === $a->kind ? $at[$a->key] <=> $at[$b->key] : (int) $collator->compare($a->name ?? '', $b->name ?? '')));
    }

    /**
     * @param list<string>|null  $kept
     * @param list<ServingTable> $tables
     *
     * @return list<ServingTable> the kept order less the places gone, then the places it does not name in their starting order
     */
    public static function reconciled(?array $kept, array $tables): array
    {
        $byKey = Dict\from_entries(Vec\map($tables, static fn (ServingTable $one): array => [$one->key, $one]));
        $placed = Vec\filter_nulls(Vec\map($kept ?? [], static fn (string $key): ?ServingTable => $byKey[$key] ?? null));
        $named = Dict\flip(self::keys($placed));

        return [...$placed, ...self::startingOrder(Vec\filter($tables, static fn (ServingTable $one): bool => !isset($named[$one->key])))];
    }

    /** @return list<string> */
    public static function keys(array $tables): array
    {
        return Vec\map($tables, static fn (ServingTable $one): string => $one->key);
    }

    /** @return array<string, string> each place's section id, by key */
    public static function membership(array $tables): array
    {
        return Dict\from_entries(Vec\map($tables, static fn (ServingTable $one): array => [$one->key, $one->section?->getId()->toRfc4122() ?? '']));
    }
}
