<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant;

use App\Domain\Seating\AutoSeat\Accepted;
use App\Domain\Seating\AutoSeat\ProposalReader;
use App\Domain\Seating\FloorGeometry;
use App\Domain\Seating\GuestSeater;
use App\Domain\Seating\Moved;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\SeatAssignment;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\GuestReply;
use App\Http\Exception\ApiException;
use App\Repository\GuestRepository;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingTableRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/**
 * Seats the tables of the assistant's proposal the person accepts (sc-3993), each all or none, as Auto-seat's Accept does (sc-4019): a table whose chairs changed since the proposal stamped it is refused, and the others are seated. A guest who has since been seated or stopped coming has left the proposal, and is passed over.
 *
 * @phpstan-type Asked array{tableId: string, stamp: string, seats: list<array{guestId: string, seat: int}>}
 */
final readonly class ProposedSeatsAccepter
{
    public function __construct(
        private GuestSeater $guestSeater,
        private SeatingTableRepository $seatingTableRepository,
        private SeatAssignmentRepository $seatAssignmentRepository,
        private GuestRepository $guestRepository,
    ) {
    }

    /** @param non-empty-list<Asked> $asked */
    public function accept(Event $event, SeatingPlan $plan, User $by, array $asked): Accepted
    {
        $accepted = [];
        $refused = [];

        $moved = $this->guestSeater->seatProposed($event, $plan, $by, function () use ($event, $plan, $asked, &$accepted, &$refused): Moved {
            $tables = Dict\from_entries(Vec\map($this->seatingTableRepository->findInPlan($plan), static fn (SeatingTable $table): array => [$table->getId()->toRfc4122(), $table]));
            $assignments = $this->seatAssignmentRepository->findInPlan($plan);
            $seated = Dict\from_entries(Vec\map($assignments, static fn (SeatAssignment $at): array => [$at->getGuest()->getId()->toRfc4122(), true]));
            $askedOf = Dict\from_entries(Vec\map($asked, static fn (array $one): array => [$one['tableId'], $one]));
            $moves = [];

            foreach (FloorGeometry::inReadingOrder(Vec\filter_nulls(Vec\map(Vec\keys($askedOf), static fn (string $id): ?SeatingTable => $tables[$id] ?? null))) as $table) {
                $one = $askedOf[$table->getId()->toRfc4122()];
                $guests = Vec\filter_nulls(Vec\map($one['seats'], fn (array $seat): ?array => $this->waiting($event, $seat['guestId'], $seated, $seat['seat'])));
                $free = Vec\filter(GuestSeater::usableChairs($table), static fn (int $chair): bool => !Iter\any($assignments, static fn (SeatAssignment $at): bool => $at->getPlaceId()->equals($table->getId()) && $at->getSeat() === $chair));
                $chairs = Vec\map($guests, static fn (array $seat): int => $seat['seat']);

                if ($one['stamp'] !== ProposalReader::stamp($table, $assignments) || Iter\count(Vec\unique($chairs)) !== Iter\count($chairs) || !Iter\all($chairs, static fn (int $chair): bool => Iter\contains($free, $chair))) {
                    $refused[] = $table;

                    continue;
                }

                if ([] === $guests) {
                    continue;
                }

                $accepted[] = $table;

                foreach ($guests as $seat) {
                    $moves[] = ['guest' => $seat['guest'], 'from' => null, 'to' => ['place' => $table, 'seat' => $seat['seat']]];
                }
            }

            if ([] === $accepted && [] !== $refused && 1 === Iter\count($asked)) {
                throw new ApiException(ErrorCode::SeatingProposalChanged, 'seating.assistant_proposal_changed', parameters: ['{table}' => $refused[0]->getName()]);
            }

            if ([] === $accepted && [] === $refused) {
                throw new ApiException(ErrorCode::SeatingNoProposal, 'seating.no_proposal');
            }

            return new Moved($moves, false);
        });

        return new Accepted($moved, $accepted, $refused);
    }

    /**
     * @param array<string, true> $seated
     *
     * @return ?array{guest: Guest, seat: int} null for a guest who has left the proposal
     */
    private function waiting(Event $event, string $guestId, array $seated, int $seat): ?array
    {
        if (!Uuid::isValid($guestId)) {
            return null;
        }

        $guest = $this->guestRepository->findOneInEvent($event->getId(), Uuid::fromString($guestId));

        if (null === $guest || $guest->isErased() || !GuestSeater::mayBeSeated($guest) || Iter\contains_key($seated, $guest->getId()->toRfc4122())) {
            return null;
        }

        return GuestReply::Coming === ($guest->getHost() ?? $guest)->getReply() ? ['guest' => $guest, 'seat' => $seat] : null;
    }
}
