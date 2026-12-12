<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant;

use App\Domain\Seating\AutoSeat\ProposalReader;
use App\Domain\Seating\FloorGeometry;
use App\Domain\Seating\GuestSeater;
use App\Domain\Seating\SeatingNotes;
use App\Domain\Seating\WithoutSeat;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\SeatAssignment;
use App\Repository\GuestRepository;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingTableRepository;
use Psl\Vec;

/** A plan as the assistant seats it (sc-3993): its tables in reading order with their free chairs, and the parties coming without a seat in Without a seat's order, as Auto-seat reads them (sc-4019). */
final readonly class SeatingRoster
{
    public function __construct(
        private SeatingPlanRepository $seatingPlanRepository,
        private SeatingTableRepository $seatingTableRepository,
        private SeatAssignmentRepository $seatAssignmentRepository,
        private WithoutSeat $withoutSeat,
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
        $listed = Vec\filter($this->guestRepository->findOnList($event), static fn (Guest $guest): bool => !$guest->isErased());
        $waiting = Vec\filter($listed, GuestSeater::mayBeSeated(...));
        $seated = Vec\map($assignments, static fn (SeatAssignment $at): string => $at->getGuest()->getId()->toRfc4122());
        $parties = WithoutSeat::parties($waiting, $assignments);

        return new Roster(
            $plan,
            $this->withoutSeat->tables($plan, $tables, $assignments),
            $parties,
            $this->seatingNotes->roomAccessOf(Vec\flatten($parties)),
            $this->seatingNotes->on($event),
            Vec\map($waiting, static fn (Guest $guest): string => $guest->getId()->toRfc4122()),
            $seated,
            Vec\map($listed, static fn (Guest $guest): string => $guest->getId()->toRfc4122()),
            null !== $this->proposalReader->standing($event, $tables, $assignments, $waiting),
        );
    }
}
