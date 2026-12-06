<?php

declare(strict_types=1);

namespace App\Domain\Seating\AutoSeat;

use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/**
 * @phpstan-type Table array{id: string, free: list<int>, seats: int, wraps: bool, wheelchair: list<int>, nearExit: bool, seated: list<string>}
 * @phpstan-type Party array{lead: string, members: list<string>, group: ?string, apart: list<string>, together: list<string>, exit: bool, wheelchair: list<string>}
 * @phpstan-type Placed array{tableId: string, seat: int, guestId: string}
 * @phpstan-type Left array{guestId: string, size: int, reason: 'together'|'apart'|'exit'|'wheelchair'}
 */
final class GroupSeatPlanner
{
    /**
     * @param list<Table> $tables  in reading order
     * @param list<Party> $parties in list order, which breaks every tie
     *
     * @return array{placed: list<Placed>, left: list<Left>}
     */
    public static function propose(array $tables, array $parties): array
    {
        $byId = Dict\from_entries(Vec\map($tables, static fn (array $table): array => [$table['id'], $table]));
        $order = Vec\map($tables, static fn (array $table): string => $table['id']);
        $placed = [];
        $left = [];

        foreach (PartyOrder::inGroups($parties) as $group) {
            $used = [];

            foreach ($group as $index => $party) {
                $size = Iter\count($party['members']);
                $fits = Vec\filter($order, static fn (string $id): bool => null !== self::run($byId[$id], $size, 0));
                $kept = Vec\filter($fits, static fn (string $id): bool => [] === Vec\filter($byId[$id]['seated'], static fn (string $one): bool => Iter\contains($party['apart'], $one)));
                $nearEnough = Vec\filter($kept, static fn (string $id): bool => !$party['exit'] || $byId[$id]['nearExit']);
                $open = Vec\filter($nearEnough, static fn (string $id): bool => null !== self::run($byId[$id], $size, Iter\count($party['wheelchair'])));

                if ([] === $open) {
                    $left[] = ['guestId' => $party['lead'], 'size' => $size, 'reason' => match (true) {
                        [] === $fits => 'together',
                        [] === $kept => 'apart',
                        [] === $nearEnough => 'exit',
                        default => 'wheelchair',
                    }];

                    continue;
                }

                $rest = Iter\reduce(Vec\slice($group, $index), static fn (int $sum, array $one): int => $sum + Iter\count($one['members']), 0);
                $withPartner = Vec\filter($open, static fn (string $id): bool => [] !== Vec\filter($byId[$id]['seated'], static fn (string $one): bool => Iter\contains($party['together'], $one)));
                $inUse = Vec\filter($open, static fn (string $id): bool => Iter\contains($used, $id));
                $preferred = null === $party['group']
                    ? [...$withPartner, ...$inUse]
                    : [...Vec\filter($withPartner, static fn (string $id): bool => Iter\contains($used, $id)), ...$inUse, ...$withPartner];
                $pick = Iter\first($preferred)
                    ?? Iter\first(Vec\filter($open, static fn (string $id): bool => Iter\count($byId[$id]['free']) >= $rest))
                    ?? $open[0];
                $table = $byId[$pick];
                $chairs = self::run($table, $size, Iter\count($party['wheelchair'])) ?? [];
                $needing = Vec\filter($party['members'], static fn (string $one): bool => Iter\contains($party['wheelchair'], $one));
                $theirs = Vec\take(Vec\filter($chairs, static fn (int $seat): bool => Iter\contains($table['wheelchair'], $seat)), Iter\count($needing));
                $seats = [...$theirs, ...Vec\filter($chairs, static fn (int $seat): bool => !Iter\contains($theirs, $seat))];
                $members = [...$needing, ...Vec\filter($party['members'], static fn (string $one): bool => !Iter\contains($needing, $one))];

                foreach ($members as $at => $guest) {
                    $placed[] = ['tableId' => $pick, 'seat' => $seats[$at], 'guestId' => $guest];
                }

                $byId[$pick] = [
                    ...$table,
                    'free' => Vec\filter($table['free'], static fn (int $seat): bool => !Iter\contains($chairs, $seat)),
                    'seated' => [...$table['seated'], ...$party['members']],
                ];

                if (!Iter\contains($used, $pick)) {
                    $used[] = $pick;
                }
            }
        }

        $rank = Dict\flip($order);

        return ['placed' => Vec\sort($placed, static fn (array $a, array $b): int => [$rank[$a['tableId']], $a['seat']] <=> [$rank[$b['tableId']], $b['seat']]), 'left' => $left];
    }

    /**
     * @param Table $table
     *
     * @return ?list<int>
     */
    private static function run(array $table, int $size, int $spaces): ?array
    {
        if ($size > Iter\count($table['free'])) {
            return null;
        }

        $last = $table['wraps'] ? $table['seats'] : $table['seats'] - $size + 1;

        foreach ($last >= 1 ? Vec\range(1, $last) : [] as $start) {
            $run = Vec\map(Vec\range(0, $size - 1), static fn (int $step): int => (($start - 1 + $step) % $table['seats']) + 1);

            if (Iter\all($run, static fn (int $seat): bool => Iter\contains($table['free'], $seat))
                && Iter\count(Vec\filter($run, static fn (int $seat): bool => Iter\contains($table['wheelchair'], $seat))) >= $spaces) {
                return $run;
            }
        }

        return null;
    }
}
