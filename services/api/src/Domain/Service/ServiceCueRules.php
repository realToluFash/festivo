<?php

declare(strict_types=1);

namespace App\Domain\Service;

use Psl\Iter;
use Psl\Vec;

/** When the next course is suggested (sc-4009): once the share of tables served the current one reaches its threshold. */
final class ServiceCueRules
{
    /**
     * A table counts once someone at it is due the course, and is served once all of them are, as sc-34107 counts Served.
     *
     * @param list<array{fired: bool, due: list<bool>}> $tables each table's due guests, true where served
     *
     * @return array{served: int, of: int}
     */
    public static function share(array $tables): array
    {
        $counted = Vec\filter($tables, static fn (array $table): bool => $table['fired'] && [] !== $table['due']);

        return [
            'served' => Iter\count(Vec\filter($counted, static fn (array $table): bool => Iter\all($table['due'], static fn (bool $served): bool => $served))),
            'of' => Iter\count($counted),
        ];
    }

    public static function reaches(int $served, int $of, int $suggestAt): bool
    {
        return $of > 0 && $served * 100 >= $of * $suggestAt;
    }
}
