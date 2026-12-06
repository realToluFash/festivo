<?php

declare(strict_types=1);

namespace App\Domain\Seating\AutoSeat;

use Closure;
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
            $need = self::seatsFromEachOn($group);
            $ahead = null;

            foreach ($group as $index => $party) {
                $size = Iter\count($party['members']);
                $fits = Vec\filter($order, static fn (string $id): bool => null !== self::run($byId[$id], $size, 0));
                $kept = Vec\filter($fits, static fn (string $id): bool => [] === Vec\filter($byId[$id]['seated'], static fn (string $one): bool => Iter\contains($party['apart'], $one)));
                $nearEnough = Vec\filter($kept, static fn (string $id): bool => !$party['exit'] || $byId[$id]['nearExit']);
                $open = Vec\filter($nearEnough, static fn (string $id): bool => null !== self::run($byId[$id], $size, Iter\count($party['wheelchair'])));

                if ([] === $open) {
                    $ahead = null;
                    $left[] = ['guestId' => $party['lead'], 'size' => $size, 'reason' => match (true) {
                        [] === $fits => 'together',
                        [] === $kept => 'apart',
                        [] === $nearEnough => 'exit',
                        default => 'wheelchair',
                    }];

                    continue;
                }

                $plain = self::plainPick($byId, $order, $used, $size, $need[$index], static fn (string $id): bool => Iter\contains($open, $id)) ?? $open[0];
                $withPartner = Vec\filter($open, static fn (string $id): bool => [] !== Vec\filter($byId[$id]['seated'], static fn (string $one): bool => Iter\contains($party['together'], $one)));
                $partner = Iter\first(Vec\filter($withPartner, static fn (string $id): bool => Iter\contains($used, $id))) ?? Iter\first($withPartner);
                $pick = $plain;

                if (null !== $partner && null === $party['group']) {
                    $pick = $withPartner[0];
                    $ahead = null;
                } elseif (null !== $partner && $partner !== $plain) {
                    $ahead ??= self::cost($byId, $order, $group, $need, $index, $used, $plain, null);
                    $withNote = self::cost($byId, $order, $group, $need, $index, $used, $partner, $ahead);
                    [$pick, $ahead] = null === $withNote ? [$plain, $ahead] : [$partner, $withNote];
                }
                [$byId, $seated] = self::seat($byId, $pick, $party);
                $placed = [...$placed, ...$seated];

                if (!Iter\contains($used, $pick)) {
                    $used[] = $pick;
                }
            }
        }

        $rank = Dict\flip($order);

        return ['placed' => Vec\sort($placed, static fn (array $a, array $b): int => [$rank[$a['tableId']], $a['seat']] <=> [$rank[$b['tableId']], $b['seat']]), 'left' => $left];
    }

    /**
     * @param list<Party> $group
     *
     * @return list<int> the seats parties `$at` to the last still need, for each `$at`
     */
    private static function seatsFromEachOn(array $group): array
    {
        $need = [];
        $sum = 0;

        foreach (Vec\reverse($group) as $party) {
            $sum += Iter\count($party['members']);
            $need[] = $sum;
        }

        return Vec\reverse($need);
    }

    /**
     * @param array<string, Table>  $byId
     * @param list<string>          $order
     * @param list<string>          $used
     * @param Closure(string): bool $opens
     */
    private static function plainPick(array $byId, array $order, array $used, int $size, int $seats, Closure $opens): ?string
    {
        $isUsed = Dict\flip($used);

        foreach ($order as $id) {
            if (Iter\contains_key($isUsed, $id) && Iter\count($byId[$id]['free']) >= $size && $opens($id)) {
                return $id;
            }
        }

        $first = null;

        foreach ($order as $id) {
            $free = Iter\count($byId[$id]['free']);

            if ($free < $size || (null !== $first && $free < $seats) || !$opens($id)) {
                continue;
            }

            if ($free >= $seats) {
                return $id;
            }

            $first = $id;
        }

        return $first;
    }

    /**
     * @param array<string, Table> $byId
     * @param list<string>         $order
     * @param list<Party>          $group
     * @param list<int>            $need
     * @param non-negative-int     $index
     * @param list<string>         $used
     * @param ?array{int, int}     $bound
     *
     * @return ?array{int, int} the parties left over, then the tables used; null once past `$bound`, since neither can fall
     */
    private static function cost(array $byId, array $order, array $group, array $need, int $index, array $used, string $pick, ?array $bound): ?array
    {
        [$byId] = self::seat($byId, $pick, $group[$index]);
        $used = Iter\contains($used, $pick) ? $used : [...$used, $pick];
        $leftOver = 0;

        foreach (Vec\slice($group, $index + 1) as $offset => $next) {
            if (null !== $bound && [$leftOver, Iter\count($used)] > $bound) {
                return null;
            }

            $size = Iter\count($next['members']);
            $opens = static fn (string $id): bool => (!$next['exit'] || $byId[$id]['nearExit'])
                && ([] === $next['apart'] || [] === Vec\filter($byId[$id]['seated'], static fn (string $one): bool => Iter\contains($next['apart'], $one)))
                && null !== self::run($byId[$id], $size, Iter\count($next['wheelchair']));
            $table = self::plainPick($byId, $order, $used, $size, $need[$index + 1 + $offset], $opens);

            if (null === $table) {
                ++$leftOver;

                continue;
            }

            [$byId] = self::seat($byId, $table, $next);
            $used = Iter\contains($used, $table) ? $used : [...$used, $table];
        }

        return null !== $bound && [$leftOver, Iter\count($used)] > $bound ? null : [$leftOver, Iter\count($used)];
    }

    /**
     * @param array<string, Table> $byId
     * @param Party                $party
     *
     * @return array{array<string, Table>, list<Placed>}
     */
    private static function seat(array $byId, string $pick, array $party): array
    {
        $table = $byId[$pick];
        $chairs = self::run($table, Iter\count($party['members']), Iter\count($party['wheelchair'])) ?? [];
        $needing = Vec\filter($party['members'], static fn (string $one): bool => Iter\contains($party['wheelchair'], $one));
        $theirs = Vec\take(Vec\filter($chairs, static fn (int $seat): bool => Iter\contains($table['wheelchair'], $seat)), Iter\count($needing));
        $seats = [...$theirs, ...Vec\filter($chairs, static fn (int $seat): bool => !Iter\contains($theirs, $seat))];
        $members = [...$needing, ...Vec\filter($party['members'], static fn (string $one): bool => !Iter\contains($needing, $one))];
        $byId[$pick] = [
            ...$table,
            'free' => Vec\filter($table['free'], static fn (int $seat): bool => !Iter\contains($chairs, $seat)),
            'seated' => [...$table['seated'], ...$party['members']],
        ];

        return [$byId, Vec\map_with_key($members, static fn (int $at, string $guest): array => ['tableId' => $pick, 'seat' => $seats[$at], 'guestId' => $guest])];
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

        $free = Dict\flip($table['free']);
        $wheelchair = Dict\flip($table['wheelchair']);
        $last = $table['wraps'] ? $table['seats'] : $table['seats'] - $size + 1;

        foreach ($last >= 1 ? Vec\range(1, $last) : [] as $start) {
            $run = [];
            $reachable = 0;

            foreach (Vec\range(0, $size - 1) as $step) {
                $seat = (($start - 1 + $step) % $table['seats']) + 1;

                if (!Iter\contains_key($free, $seat)) {
                    continue 2;
                }

                $run[] = $seat;
                $reachable += Iter\contains_key($wheelchair, $seat) ? 1 : 0;
            }

            if ($reachable >= $spaces) {
                return $run;
            }
        }

        return null;
    }
}
