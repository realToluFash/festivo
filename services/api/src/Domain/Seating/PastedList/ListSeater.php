<?php

declare(strict_types=1);

namespace App\Domain\Seating\PastedList;

use App\Domain\Seating\ChairRun;
use App\Domain\Seating\GuestSeater;
use App\Domain\Seating\Moved;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\SeatAssignment;
use App\Entity\SeatingListSave;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Http\Exception\ApiException;
use App\Http\IdempotencyKey;
use App\Repository\GuestRepository;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingListSaveRepository;
use App\Repository\SeatingTableRepository;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/**
 * Seats a table list its planner pasted and checked (sc-214481), all of it or none. The list is read on the device: only the people and tables it matched come here, as the check showed them, and anything that has changed since refuses the save.
 *
 * @phpstan-import-type Move from GuestSeater
 *
 * @phpstan-type Asked array{tableId: string, name: string, people: list<array{guestId: string, at: ?string}>}
 * @phpstan-type Change array{kind: 'gone', tableId: string}|array{kind: 'renamed', tableId: string, to: string}|array{kind: 'filled', tableId: string, over: int}|array{kind: 'removed'|'notComing'|'unseated', guestId: string}|array{kind: 'moved', guestId: string, to: string}
 */
final readonly class ListSeater
{
    public function __construct(
        private GuestSeater $guestSeater,
        private GuestRepository $guestRepository,
        private SeatingTableRepository $seatingTableRepository,
        private SeatAssignmentRepository $seatAssignmentRepository,
        private SeatingListSaveRepository $seatingListSaveRepository,
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
    ) {
    }

    /** @param list<Asked> $asked each person at most once */
    public function seat(Event $event, SeatingPlan $plan, User $by, IdempotencyKey $sent, array $asked): SeatingListSave
    {
        $save = null;

        $this->guestSeater->seatListed($event, $plan, $by, function () use ($event, $plan, $by, $sent, $asked, &$save): Moved {
            $save = $this->seatingListSaveRepository->findWith($plan, $by, $sent->key);

            if (null !== $save) {
                return $save->getFingerprint() === $sent->fingerprint
                    ? new Moved([], false)
                    : throw new ApiException(ErrorCode::IdempotencyKeyReused, 'seating.idempotency_key_reused');
            }

            $done = $this->planned($event, $plan, $asked);
            $save = new SeatingListSave($plan, $by, $sent->key, $sent->fingerprint, GuestSeater::refsOf($done), $done->apart, $this->clock->now());
            $this->entityManager->persist($save);

            return $done;
        });

        return $save ?? throw new LogicException('A seating list leaves its save.');
    }

    /** @param list<Asked> $asked */
    private function planned(Event $event, SeatingPlan $plan, array $asked): Moved
    {
        $tables = Dict\from_entries(Vec\map($this->seatingTableRepository->findInPlan($plan), static fn (SeatingTable $table): array => [$table->getId()->toRfc4122(), $table]));
        $guests = Dict\from_entries(Vec\map($this->guestRepository->findOnList($event), static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest]));
        $assignments = $this->seatAssignmentRepository->findInPlan($plan);
        $now = Dict\from_entries(Vec\map($assignments, static fn (SeatAssignment $at): array => [$at->getGuest()->getId()->toRfc4122(), $at]));

        $byPlace = Dict\group_by($assignments, static fn (SeatAssignment $at): string => $at->getPlaceId()->toRfc4122());

        $changes = [];
        $coming = [];
        $leaving = [];

        foreach ($asked as $one) {
            $table = $tables[$one['tableId']] ?? null;

            if (null === $table) {
                $changes[] = ['kind' => 'gone', 'tableId' => $one['tableId']];
            } elseif ($table->getName() !== $one['name']) {
                $changes[] = ['kind' => 'renamed', 'tableId' => $one['tableId'], 'to' => $table->getName()];
            }

            foreach ($one['people'] as $person) {
                $guest = $guests[$person['guestId']] ?? null;
                $at = $now[$person['guestId']] ?? null;
                $change = self::changeOf($person, $guest, $at);

                if (null !== $change) {
                    $changes[] = $change;
                } elseif (null !== $guest && $at?->getPlaceId()->toRfc4122() !== $one['tableId']) {
                    $coming[$one['tableId']][] = $guest;
                    $leaving[$person['guestId']] = true;
                }
            }
        }

        $moves = [];
        $apart = false;

        foreach ($coming as $tableId => $people) {
            $table = $tables[$tableId] ?? null;

            if (null === $table) {
                continue;
            }

            $here = $byPlace[$tableId] ?? [];
            $kept = Vec\map(Vec\filter($here, static fn (SeatAssignment $at): bool => !Iter\contains_key($leaving, $at->getGuest()->getId()->toRfc4122())), static fn (SeatAssignment $at): int => $at->getSeat());
            $free = Vec\filter(GuestSeater::usableChairs($table), static fn (int $seat): bool => !Iter\contains($kept, $seat));
            $over = Iter\count($people) - Iter\count($free);

            if ($over > 0) {
                $changes[] = ['kind' => 'filled', 'tableId' => $tableId, 'over' => $over];

                continue;
            }

            $parties = Dict\group_by($people, static fn (Guest $guest): string => ($guest->getHost() ?? $guest)->getId()->toRfc4122());
            $chairs = ListChairs::share($table, $free, Vec\map($here, static fn (SeatAssignment $at): int => $at->getSeat()), Dict\map($parties, static fn (array $party): int => Iter\count($party)));

            foreach ($parties as $id => $party) {
                $apart = $apart || !ChairRun::unbroken($table, $chairs[$id]);

                foreach ($party as $index => $guest) {
                    $at = $now[$guest->getId()->toRfc4122()] ?? null;
                    $moves[] = ['guest' => $guest, 'from' => null === $at ? null : ['place' => $at->getPlace(), 'seat' => $at->getSeat()], 'to' => ['place' => $table, 'seat' => $chairs[$id][$index]]];
                }
            }
        }

        if ([] !== $changes) {
            throw new ApiException(ErrorCode::SeatingListChanged, 'seating.list_changed', members: ['changes' => $changes]);
        }

        return new Moved($moves, $apart);
    }

    /**
     * @param array{guestId: string, at: ?string} $person as the check showed them
     *
     * @return ?Change
     */
    private static function changeOf(array $person, ?Guest $guest, ?SeatAssignment $at): ?array
    {
        return match (true) {
            null === $guest => ['kind' => 'removed', 'guestId' => $person['guestId']],
            !GuestSeater::mayBeSeated($guest) => ['kind' => 'notComing', 'guestId' => $person['guestId']],
            $at?->getPlaceId()->toRfc4122() === $person['at'] => null,
            null === $at => ['kind' => 'unseated', 'guestId' => $person['guestId']],
            default => ['kind' => 'moved', 'guestId' => $person['guestId'], 'to' => GuestSeater::placeName($at->getPlace())],
        };
    }
}
