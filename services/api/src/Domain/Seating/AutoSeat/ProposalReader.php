<?php

declare(strict_types=1);

namespace App\Domain\Seating\AutoSeat;

use App\Domain\Seating\FloorGeometry;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\ProposedSeat;
use App\Entity\SeatAssignment;
use App\Entity\SeatingTable;
use App\Entity\SeatProposal;
use App\Repository\ProposedSeatRepository;
use App\Repository\SeatProposalRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/**
 * @phpstan-import-type LeftOver from SeatProposal
 *
 * @phpstan-type Standing array{proposal: SeatProposal, tables: list<array{table: SeatingTable, changed: bool, seats: list<ProposedSeat>}>, leftOver: list<LeftOver>}
 */
final readonly class ProposalReader
{
    public function __construct(
        private SeatProposalRepository $seatProposalRepository,
        private ProposedSeatRepository $proposedSeatRepository,
    ) {
    }

    /**
     * @param list<SeatingTable>   $tables      the plan's
     * @param list<SeatAssignment> $assignments the plan's
     * @param list<Guest>          $waiting     every guest who may be seated
     *
     * @return ?Standing null when nothing is left in it
     */
    public function standing(Event $event, array $tables, array $assignments, array $waiting): ?array
    {
        $proposal = $this->seatProposalRepository->findOneForEvent($event);

        if (null === $proposal) {
            return null;
        }

        $rows = $this->proposedSeatRepository->findIn($proposal);
        $mayBeSeated = Dict\from_entries(Vec\map($waiting, static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), true]));
        $chairOf = Dict\from_entries(Vec\map($assignments, static fn (SeatAssignment $at): array => [$at->getGuest()->getId()->toRfc4122(), $at->getPlaceId()->toRfc4122() . '#' . $at->getSeat()]));
        $standing = Vec\filter($rows, static fn (ProposedSeat $row): bool => Iter\contains_key($mayBeSeated, $row->getGuest()->getId()->toRfc4122()) && !Iter\contains_key($chairOf, $row->getGuest()->getId()->toRfc4122()));
        $accepted = Vec\filter($rows, static fn (ProposedSeat $row): bool => ($chairOf[$row->getGuest()->getId()->toRfc4122()] ?? null) === self::chairKey($row));
        $stamps = $proposal->getStamps();
        $proposedAt = Vec\filter(FloorGeometry::inReadingOrder($tables), static fn (SeatingTable $table): bool => Iter\any($standing, static fn (ProposedSeat $row): bool => $row->getTable()->getId()->equals($table->getId())));

        $leftOver = Vec\filter($proposal->getLeftOver(), static fn (array $one): bool => Iter\contains_key($mayBeSeated, $one['guestId']) && !Iter\contains_key($chairOf, $one['guestId']));

        if ([] === $proposedAt && [] === $leftOver) {
            return null;
        }

        return [
            'proposal' => $proposal,
            'tables' => Vec\map($proposedAt, static fn (SeatingTable $table): array => [
                'table' => $table,
                'changed' => ($stamps[$table->getId()->toRfc4122()] ?? '') !== self::stamp($table, $assignments, $accepted),
                'seats' => Vec\filter($standing, static fn (ProposedSeat $row): bool => $row->getTable()->getId()->equals($table->getId())),
            ]),
            'leftOver' => $leftOver,
        ];
    }

    /**
     * @param list<SeatAssignment> $assignments
     * @param list<ProposedSeat>   $accepted    their chairs are left out, so Accept and its Undo leave a table unchanged
     */
    public static function stamp(SeatingTable $table, array $assignments, array $accepted = []): string
    {
        $skip = Dict\from_entries(Vec\map($accepted, static fn (ProposedSeat $row): array => [self::chairKey($row) . '@' . $row->getGuest()->getId()->toRfc4122(), true]));
        $there = Vec\filter(
            $assignments,
            static fn (SeatAssignment $at): bool => $at->getPlaceId()->equals($table->getId()) && !Iter\contains_key($skip, $at->getPlaceId()->toRfc4122() . '#' . $at->getSeat() . '@' . $at->getGuest()->getId()->toRfc4122()),
        );
        $seated = Vec\sort(Vec\map($there, static fn (SeatAssignment $at): string => $at->getSeat() . ':' . $at->getGuest()->getId()->toRfc4122()));

        return Str\join([
            (string) $table->getSeats(),
            Str\join(Vec\map(Vec\sort($table->getUnusableSeats()), static fn (int $seat): string => (string) $seat), ','),
            Str\join(Vec\map(Vec\sort($table->getWheelchairSpaces()), static fn (int $seat): string => (string) $seat), ','),
            Str\join($seated, ','),
        ], '|');
    }

    private static function chairKey(ProposedSeat $row): string
    {
        return $row->getTable()->getId()->toRfc4122() . '#' . $row->getSeat();
    }
}
