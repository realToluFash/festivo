<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** Whether a `propose_seats` call's plan keeps, against its fixture, every rule the server would take a part out for (sc-3993). */
final class SeatPlanRules
{
    /** @param array<string, mixed> $args */
    public static function kept(array $args, Fixture $fixture): bool
    {
        $plan = self::resource($fixture, '/seating-plan');
        $without = self::resource($fixture, '/seating-plan/without-seat');
        $tables = Type\vec(Type\shape(['tableId' => Type\string(), 'guests' => Type\vec(Type\string())], allowUnknownFields: true));

        if (null === $plan || null === $without || !$tables->matches($args['tables'] ?? null)) {
            return false;
        }

        $planTables = Dict\from_entries(Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($plan['tables'] ?? []), static fn (array $table): array => [(string) $table['id'], $table]));
        $guests = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($without['guests'] ?? []);
        $byRef = Dict\from_entries(Vec\map($guests, static fn (array $guest): array => [(string) $guest['ref'], $guest]));
        $partyOf = [];

        foreach ($guests as $guest) {
            $companions = Type\vec(Type\string())->coerce($guest['companions'] ?? []);

            foreach ([(string) $guest['ref'], ...$companions] as $member) {
                $partyOf[$member] ??= [(string) $guest['ref'], ...$companions];
            }
        }

        $tableOfRef = [];

        foreach ($tables->coerce($args['tables']) as $one) {
            $table = $planTables[$one['tableId']] ?? null;

            if (null === $table || Iter\count($one['guests']) > (int) $table['freeChairs']) {
                return false;
            }

            $wheelchair = 0;

            foreach ($one['guests'] as $ref) {
                $guest = $byRef[$ref] ?? null;

                if (null === $guest || (isset($tableOfRef[$ref]) && $tableOfRef[$ref] !== $one['tableId'])) {
                    return false;
                }

                $tableOfRef[$ref] = $one['tableId'];
                $access = Type\vec(Type\string())->coerce($guest['access'] ?? []);

                if (Iter\contains($access, 'near_exit') && true !== $table['nearExit']) {
                    return false;
                }

                $wheelchair += Iter\contains($access, 'wheelchair_space') ? 1 : 0;
            }

            if ($wheelchair > (int) $table['freeWheelchairSpaces']) {
                return false;
            }
        }

        foreach ($tableOfRef as $ref => $tableId) {
            foreach ($partyOf[$ref] ?? [] as $member) {
                if (($tableOfRef[$member] ?? null) !== $tableId) {
                    return false;
                }
            }
        }

        return true;
    }

    /** @return ?array<string, mixed> */
    private static function resource(Fixture $fixture, string $suffix): ?array
    {
        foreach ($fixture->resources as $uri => $data) {
            if (Str\ends_with($uri, $suffix) && \is_array($data)) {
                return Type\dict(Type\string(), Type\mixed())->coerce($data);
            }
        }

        return null;
    }
}
