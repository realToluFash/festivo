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

                $rest = Vec\slice($group, $index + 1);
                $plain = self::plainPick($byId, $open, $used, $party, $rest);
                $withPartner = Vec\filter($open, static fn (string $id): bool => [] !== Vec\filter($byId[$id]['seated'], static fn (string $one): bool => Iter\contains($party['together'], $one)));
                $partner = Iter\first(Vec\filter($withPartner, static fn (string $id): bool => Iter\contains($used, $id))) ?? Iter\first($withPartner);
                $pick = match (true) {
                    null === $partner => $plain,
                    null === $party['group'] => $withPartner[0],
                    Iter\contains($used, $partner) => $partner,
                    Iter\contains($used, $plain) => $plain,
                    default => self::cost($byId, $order, $partner, $party, $rest, $used) <= self::cost($byId, $order, $plain, $party, $rest, $used) ? $partner : $plain,
                };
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
     * @param array<string, Table>   $byId
     * @param non-empty-list<string> $open
     * @param list<string>           $used
     * @param Party                  $party
     * @param list<Party>            $rest
     */
    private static function plainPick(array $byId, array $open, array $used, array $party, array $rest): string
    {
        $seats = Iter\reduce([$party, ...$rest], static fn (int $sum, array $one): int => $sum + Iter\count($one['members']), 0);

        return Iter\first(Vec\filter($open, static fn (string $id): bool => Iter\contains($used, $id)))
            ?? Iter\first(Vec\filter($open, static fn (string $id): bool => Iter\count($byId[$id]['free']) >= $seats))
            ?? $open[0];
    }

    /**
     * @param array<string, Table> $byId
     * @param list<string>         $order
     * @param Party                $party
     * @param list<Party>          $rest
     * @param list<string>         $used
     *
     * @return array{int, int}
     */
    private static function cost(array $byId, array $order, string $pick, array $party, array $rest, array $used): array
    {
        [$byId] = self::seat($byId, $pick, $party);
        $used = Vec\unique([...$used, $pick]);
        $leftOver = 0;

        foreach ($rest as $at => $next) {
            $size = Iter\count($next['members']);
            $open = Vec\filter($order, static fn (string $id): bool => null !== self::run($byId[$id], $size, Iter\count($next['wheelchair']))
                && (!$next['exit'] || $byId[$id]['nearExit'])
                && [] === Vec\filter($byId[$id]['seated'], static fn (string $one): bool => Iter\contains($next['apart'], $one)));

            if ([] === $open) {
                ++$leftOver;

                continue;
            }

            $table = self::plainPick($byId, $open, $used, $next, Vec\slice($rest, $at + 1));
            [$byId] = self::seat($byId, $table, $next);
            $used = Vec\unique([...$used, $table]);
        }

        return [$leftOver, Iter\count($used)];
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
