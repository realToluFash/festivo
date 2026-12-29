<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Domain\Seating\AutoSeat\ExitReach;
use App\Domain\Seating\AutoSeat\ProposalReader;
use App\Domain\Seating\Model\OpenTable;
use App\Entity\Guest;
use App\Entity\SeatAssignment;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Enum\GuestReply;
use App\Repository\SeatingFeatureRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** Who is coming without a seat, and the room the tables have for them: read once, for Auto-seat (sc-4019) and the assistant (sc-3993) alike. */
final readonly class WithoutSeat
{
    public function __construct(
        private SeatingFeatureRepository $seatingFeatureRepository,
    ) {
    }

    /**
     * @param list<Guest>          $waiting     every guest who may be seated
     * @param list<SeatAssignment> $assignments
     *
     * @return list<non-empty-list<Guest>> each lead first, in Without a seat's order; a party is coming when its lead is
     */
    public static function parties(array $waiting, array $assignments): array
    {
        $seated = Dict\from_entries(Vec\map($assignments, static fn (SeatAssignment $at): array => [$at->getGuest()->getId()->toRfc4122(), true]));
        $leadOf = static fn (Guest $guest): Guest => $guest->getHost() ?? $guest;
        $without = Vec\filter(
            $waiting,
            static fn (Guest $guest): bool => !Iter\contains_key($seated, $guest->getId()->toRfc4122()) && GuestReply::Coming === $leadOf($guest)->getReply(),
        );

        /** @var list<non-empty-list<Guest>> */
        return Vec\map(Dict\group_by(
            Vec\sort($without, static fn (Guest $a, Guest $b): int => [$leadOf($a)->getPosition(), null === $a->getHost() ? 0 : 1, $a->getPosition()] <=> [$leadOf($b)->getPosition(), null === $b->getHost() ? 0 : 1, $b->getPosition()]),
            static fn (Guest $guest): string => $leadOf($guest)->getId()->toRfc4122(),
        ), self::ledInStead(...));
    }

    /**
     * A household coming without its named guest is led by its first named companion, or by its unnamed place once none is left, as the clients lead it (sc-5223).
     *
     * @param list<Guest> $party
     *
     * @return list<Guest>
     */
    private static function ledInStead(array $party): array
    {
        $first = $party[0] ?? null;

        if (null === $first || null === GuestSeater::householdOf($first)) {
            return $party;
        }

        $named = Vec\filter($party, static fn (Guest $guest): bool => null !== $guest->getFullName());

        if ([] === $named) {
            return $party;
        }

        return [$named[0], ...Vec\filter($party, static fn (Guest $guest): bool => $guest !== $named[0])];
    }

    /**
     * @param list<SeatingTable>   $tables      in reading order
     * @param list<SeatAssignment> $assignments
     *
     * @return list<OpenTable> in the same order
     */
    public function tables(SeatingPlan $plan, array $tables, array $assignments): array
    {
        $features = $this->seatingFeatureRepository->findInPlan($plan);

        return Vec\map($tables, static function (SeatingTable $table) use ($assignments, $features): OpenTable {
            $there = Vec\filter($assignments, static fn (SeatAssignment $at): bool => $at->getPlaceId()->equals($table->getId()));
            $taken = Vec\map($there, static fn (SeatAssignment $at): int => $at->getSeat());
            $free = Vec\filter(GuestSeater::usableChairs($table), static fn (int $seat): bool => !Iter\contains($taken, $seat));

            return new OpenTable(
                $table,
                $free,
                Vec\filter($table->getWheelchairSpaces(), static fn (int $seat): bool => Iter\contains($free, $seat)),
                ExitReach::near($table, $features),
                Vec\map($there, static fn (SeatAssignment $at): Guest => $at->getGuest()),
                ProposalReader::stamp($table, $assignments),
            );
        });
    }
}
