<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant;

use App\Domain\Seating\AutoSeat\ExitReach;
use App\Domain\Seating\AutoSeat\ProposalReader;
use App\Domain\Seating\FloorGeometry;
use App\Domain\Seating\GuestSeater;
use App\Domain\Seating\SeatingNotes;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\SeatAssignment;
use App\Entity\SeatingTable;
use App\Enum\GuestReply;
use App\Repository\GuestRepository;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingFeatureRepository;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingTableRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** A plan as the assistant seats it (sc-3993): its tables in reading order with their free chairs, and the parties coming without a seat in Without a seat's order, as Auto-seat reads them (sc-4019). */
final readonly class SeatingRoster
{
    public function __construct(
        private SeatingPlanRepository $seatingPlanRepository,
        private SeatingTableRepository $seatingTableRepository,
        private SeatAssignmentRepository $seatAssignmentRepository,
        private SeatingFeatureRepository $seatingFeatureRepository,
        private GuestRepository $guestRepository,
        private SeatingNotes $seatingNotes,
        private ProposalReader $proposalReader,
    ) {
    }

    /** @return ?Roster null when the event has no plan */
    public function of(Event $event): ?Roster
    {
        $plan = $this->seatingPlanRepository->findOneForEvent($event);

        if (null === $plan) {
            return null;
        }

        $tables = FloorGeometry::inReadingOrder($this->seatingTableRepository->findInPlan($plan));
        $assignments = $this->seatAssignmentRepository->findInPlan($plan);
        $features = $this->seatingFeatureRepository->findInPlan($plan);
        $listed = Vec\filter($this->guestRepository->findOnList($event), static fn (Guest $guest): bool => !$guest->isErased());
        $waiting = Vec\filter($listed, GuestSeater::mayBeSeated(...));
        $seated = Dict\from_entries(Vec\map($assignments, static fn (SeatAssignment $at): array => [$at->getGuest()->getId()->toRfc4122(), true]));
        $leadOf = static fn (Guest $guest): Guest => $guest->getHost() ?? $guest;
        $without = Vec\filter($waiting, static fn (Guest $guest): bool => !Iter\contains_key($seated, $guest->getId()->toRfc4122()) && GuestReply::Coming === $leadOf($guest)->getReply());
        $byLead = Dict\group_by(
            Vec\sort($without, static fn (Guest $a, Guest $b): int => [$leadOf($a)->getPosition(), null === $a->getHost() ? 0 : 1, $a->getPosition()] <=> [$leadOf($b)->getPosition(), null === $b->getHost() ? 0 : 1, $b->getPosition()]),
            static fn (Guest $guest): string => $leadOf($guest)->getId()->toRfc4122(),
        );

        return new Roster(
            $plan,
            Vec\map($tables, static function (SeatingTable $table) use ($assignments, $features): RosterTable {
                $there = Vec\filter($assignments, static fn (SeatAssignment $at): bool => $at->getPlaceId()->equals($table->getId()));
                $taken = Vec\map($there, static fn (SeatAssignment $at): int => $at->getSeat());
                $free = Vec\filter(GuestSeater::usableChairs($table), static fn (int $seat): bool => !Iter\contains($taken, $seat));

                return new RosterTable(
                    $table,
                    $free,
                    Vec\filter($table->getWheelchairSpaces(), static fn (int $seat): bool => Iter\contains($free, $seat)),
                    ExitReach::near($table, $features),
                    Vec\map($there, static fn (SeatAssignment $at): Guest => $at->getGuest()),
                    ProposalReader::stamp($table, $assignments),
                );
            }),
            Vec\values($byLead),
            $this->seatingNotes->roomAccessOf($without),
            $this->seatingNotes->on($event),
            Vec\map($waiting, static fn (Guest $guest): string => $guest->getId()->toRfc4122()),
            Vec\keys($seated),
            Vec\map($listed, static fn (Guest $guest): string => $guest->getId()->toRfc4122()),
            null !== $this->proposalReader->standing($event, $tables, $assignments, $waiting),
        );
    }
}
