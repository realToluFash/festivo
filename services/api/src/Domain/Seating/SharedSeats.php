<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Entity\Guest;
use App\Entity\SeatAssignment;
use App\Enum\GuestReply;
use App\Repository\GuestRepository;
use App\Repository\SeatAssignmentRepository;
use App\Repository\TableSharingRepository;
use Psl\Dict;
use Psl\Vec;

/** What a guest's own page shows of the plan once the tables are shared (sc-4022): their place, and each companion's who sits somewhere else. Never who else is at the table. A household Coming without its named guest (sc-5223) has no place of its own, so every companion's is listed. */
final readonly class SharedSeats
{
    public function __construct(
        private TableSharingRepository $tableSharingRepository,
        private SeatAssignmentRepository $seatAssignmentRepository,
        private GuestRepository $guestRepository,
    ) {
    }

    /**
     * Null before sharing, after Stop sharing, and for a guest who is not Coming or has no seat, so the page's answer carries no seating field. `seat` is null for a household Coming without its named guest, and the page and Before you come list its seated companions in its place (sc-166645), named ones first as the invitation lists them, then unnamed places.
     *
     * @return ?array{seat: ?array<string, mixed>, elsewhere: list<array{name: ?string, seat: array<string, mixed>}>}
     */
    public function of(Guest $guest): ?array
    {
        if (GuestReply::Coming !== $guest->getReply() || !($this->tableSharingRepository->findOneForEvent($guest->getEvent())?->isShared() ?? false)) {
            return null;
        }

        $companions = Vec\filter(
            $this->guestRepository->findCompanionsOf($guest),
            static fn (Guest $companion): bool => null === $companion->getRemovedAt() && !$companion->isNotComingByGuest(),
        );
        $assignments = Dict\from_entries(Vec\map(
            $this->seatAssignmentRepository->findOfGuests([$guest, ...$companions]),
            static fn (SeatAssignment $assignment): array => [$assignment->getGuest()->getId()->toRfc4122(), $assignment],
        ));
        $own = $guest->isComingWithoutHolder() ? null : $assignments[$guest->getId()->toRfc4122()] ?? null;

        if (null === $own && !$guest->isComingWithoutHolder()) {
            return null;
        }

        $elsewhere = [];

        foreach ($companions as $companion) {
            $theirs = $assignments[$companion->getId()->toRfc4122()] ?? null;

            if (null !== $theirs && !(null !== $own && $theirs->getPlaceId()->equals($own->getPlaceId()))) {
                $name = $companion->getFullName();
                $elsewhere[] = ['name' => '' === $name ? null : $name, 'seat' => SeatPlace::of($theirs)];
            }
        }

        if (null === $own && [] === $elsewhere) {
            return null;
        }

        if (null === $own) {
            $elsewhere = [
                ...Vec\filter($elsewhere, static fn (array $one): bool => null !== $one['name']),
                ...Vec\filter($elsewhere, static fn (array $one): bool => null === $one['name']),
            ];
        }

        return ['seat' => null === $own ? null : SeatPlace::of($own), 'elsewhere' => $elsewhere];
    }
}
