<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Audit\Auditor;
use App\Domain\Seating\Http\SeatingSerialiser;
use App\Domain\Seating\Numbers\SeatingNumbersPublisher;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\SeatAssignment;
use App\Entity\SeatingPlan;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\ErrorCode;
use App\Enum\GuestReply;
use App\Enum\RealtimeTopic;
use App\Http\Exception\ApiException;
use App\Realtime\CheckInSignal;
use App\Realtime\RealtimePublisher;
use App\Repository\GuestRepository;
use App\Repository\ProposedSeatRepository;
use App\Repository\SeatAssignmentRepository;
use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;
use Throwable;

/**
 * @phpstan-type Chair array{place: SeatingTable|SeatingRow|SeatingSeat, seat: int}
 * @phpstan-type Move array{guest: Guest, from: ?Chair, to: ?Chair}
 * @phpstan-type ChairRef array{kind: 'table'|'row'|'seat', id: string, seat: int}
 */
final readonly class GuestSeater
{
    public const string MOVED = 'seating.guest_moved';

    public function __construct(
        private SeatAssignmentRepository $seatAssignmentRepository,
        private GuestRepository $guestRepository,
        private SeatingSerialiser $seatingSerialiser,
        private SeatingNumbersPublisher $seatingNumbersPublisher,
        private EntityManagerInterface $entityManager,
        private Auditor $auditor,
        private RealtimePublisher $realtimePublisher,
        private TranslatorInterface $translator,
        private GuestPageSignal $guestPageSignal,
        private CheckInSignal $checkInSignal,
        private ProposedSeatRepository $proposedSeatRepository,
    ) {
    }

    public function seat(Event $event, SeatingPlan $plan, User $by, Guest $guest, SeatingTable|SeatingRow|SeatingSeat $place, ?int $chair, bool $justGuest): Moved
    {
        return $this->acting($event, $plan, $by, $guest, function () use ($guest, $place, $chair, $justGuest): Moved {
            $this->refuseUnlessWaiting($guest);
            $current = $this->seatAssignmentRepository->findOneOf($guest);

            if (null !== $current && null !== $chair && $current->getSeat() === $chair && $current->getPlaceId()->equals($place->getId())) {
                throw $this->seatTaken($guest, ['takenBy' => $guest->getId()->toRfc4122()]);
            }

            $samePlace = null !== $current && null === $chair && $current->getPlaceId()->equals($place->getId());

            if ($samePlace && $place instanceof SeatingSeat) {
                return new Moved([], false);
            }

            $party = null === $current && !$justGuest ? $this->unseatedPartyOf($guest) : [];
            $seats = $this->chairsFor($place, $samePlace ? null : $guest, $chair, $guest, Iter\count($party) + 1);

            $moves = [];
            foreach ([$guest, ...$party] as $index => $one) {
                $moves[] = ['guest' => $one, 'from' => 0 === $index && null !== $current ? self::chairOf($current) : null, 'to' => ['place' => $place, 'seat' => $seats[$index]]];
            }

            return new Moved($moves, !self::together($place, $seats));
        });
    }

    public function swap(Event $event, SeatingPlan $plan, User $by, Guest $guest, Guest $other): Moved
    {
        return $this->acting($event, $plan, $by, $guest, function () use ($guest, $other): Moved {
            $this->refuseUnlessWaiting($guest);
            $theirs = $this->seatAssignmentRepository->findOneOf($other) ?? throw $this->seatTaken($guest);
            $mine = $this->seatAssignmentRepository->findOneOf($guest);
            $theirChair = self::chairOf($theirs);

            return new Moved([
                ['guest' => $guest, 'from' => null === $mine ? null : self::chairOf($mine), 'to' => $theirChair],
                ['guest' => $other, 'from' => $theirChair, 'to' => null === $mine ? null : self::chairOf($mine)],
            ], false);
        });
    }

    /** @param list<Guest> $guests */
    public function unseat(Event $event, SeatingPlan $plan, User $by, array $guests, SeatingTable|SeatingRow|SeatingSeat|null $place): Moved
    {
        return $this->acting($event, $plan, $by, $guests[0] ?? null, function () use ($guests, $place): Moved {
            $assignments = null === $place ? $this->seatAssignmentRepository->findOfGuests($guests) : $this->seatAssignmentRepository->findAt($place->getId());

            return new Moved(Vec\map($assignments, static fn (SeatAssignment $at): array => ['guest' => $at->getGuest(), 'from' => self::chairOf($at), 'to' => null]), false);
        });
    }

    public function moveEveryone(Event $event, SeatingPlan $plan, User $by, SeatingTable|SeatingRow|SeatingSeat $from, SeatingTable|SeatingRow|SeatingSeat $to): Moved
    {
        return $this->acting($event, $plan, $by, null, function () use ($from, $to): Moved {
            $there = $this->seatAssignmentRepository->findAt($from->getId());

            if ([] === $there || $from->getId()->equals($to->getId())) {
                return new Moved([], false);
            }

            $first = $there[0]->getGuest();
            $seats = $this->chairsFor($to, null, null, $first, Iter\count($there));

            return new Moved(
                Vec\map_with_key($there, static fn (int $index, SeatAssignment $at): array => ['guest' => $at->getGuest(), 'from' => self::chairOf($at), 'to' => ['place' => $to, 'seat' => $seats[$index]]]),
                !self::together($to, $seats),
            );
        });
    }

    /** @param list<Move> $moves */
    public function undo(Event $event, SeatingPlan $plan, User $by, array $moves): Moved
    {
        return $this->acting($event, $plan, $by, null, keepProposal: true, plan: function () use ($moves): Moved {
            $guests = Vec\map($moves, static fn (array $move): Guest => $move['guest']);
            $now = $this->chairKeysOf($guests);
            $moving = Dict\from_keys(Vec\map($guests, static fn (Guest $guest): string => $guest->getId()->toRfc4122()), static fn (): bool => true);

            foreach ($moves as $move) {
                $id = $move['guest']->getId()->toRfc4122();
                $stillThere = ($now[$id] ?? null) === (null === $move['to'] ? null : self::keyOf($move['to']));
                $back = $move['from'];

                if (!$stillThere || (null !== $back && (!self::mayBeSeated($move['guest']) || !$this->chairFree($back['place'], $back['seat'], $moving)))) {
                    throw new ApiException(ErrorCode::SeatingUndoStale, 'seating.undo_stale');
                }
            }

            return new Moved(Vec\map($moves, static fn (array $move): array => ['guest' => $move['guest'], 'from' => $move['to'], 'to' => $move['from']]), false);
        });
    }

    /** @param list<Guest> $selected */
    public function assignTable(Event $event, SeatingPlan $plan, User $by, array $selected, string $tableId, ?int $freeWhenChosen): Assigned
    {
        $noRoom = [];
        $notComing = [];
        $filledUp = false;

        $done = $this->acting($event, $plan, $by, null, function () use ($plan, $selected, $tableId, $freeWhenChosen, &$noRoom, &$notComing, &$filledUp): Moved {
            $table = $this->tableOn($plan, $tableId);
            $free = Iter\count(Vec\filter(self::usableChairs($table), fn (int $seat): bool => !Iter\contains_key($this->takenAt($table, null), $seat)));
            $moves = [];
            $claimed = [];
            $apart = false;
            $households = [];

            foreach ($selected as $lead) {
                $household = (self::householdOf($lead) ?? $lead)->getId()->toRfc4122();

                if (null !== $lead->getRemovedAt() || Iter\contains_key($households, $household)) {
                    continue;
                }

                $households[$household] = true;

                $party = [$lead, ...Vec\filter($this->guestRepository->findCompanionsOf(self::householdOf($lead) ?? $lead), static fn (Guest $one): bool => null === $one->getRemovedAt() && $one !== $lead)];
                $going = Vec\filter($party, self::mayBeSeated(...));

                if ([] === $going) {
                    $notComing[] = ['guest' => $lead, 'size' => Iter\count($party)];

                    continue;
                }

                $now = Dict\from_entries(Vec\map(
                    $this->seatAssignmentRepository->findOfGuests($going),
                    static fn (SeatAssignment $at): array => [$at->getGuest()->getId()->toRfc4122(), $at],
                ));
                $needing = Vec\filter($going, static fn (Guest $one): bool => true !== ($now[$one->getId()->toRfc4122()] ?? null)?->getPlaceId()->equals($table->getId()));

                if (Iter\count($needing) > $free - Iter\count($claimed)) {
                    $noRoom[] = ['guest' => $lead, 'size' => Iter\count($going)];

                    continue;
                }

                if ([] === $needing) {
                    continue;
                }

                $seats = $this->chairsFor($table, null, null, $lead, Iter\count($needing), $claimed);
                $apart = $apart || !self::together($table, $seats);
                $claimed = Vec\concat($claimed, $seats);

                foreach ($needing as $index => $one) {
                    $current = $now[$one->getId()->toRfc4122()] ?? null;
                    $moves[] = ['guest' => $one, 'from' => null === $current ? null : self::chairOf($current), 'to' => ['place' => $table, 'seat' => $seats[$index]]];
                }
            }

            $filledUp = null !== $freeWhenChosen && $free < $freeWhenChosen && [] !== $noRoom;

            return new Moved($moves, $apart);
        });

        return new Assigned($done, $noRoom, $notComing, $filledUp);
    }

    /**
     * @param list<Move>  $moves
     * @param list<Guest> $placeGone whose old place is no longer on the plan
     *
     * @return array{Moved, list<Guest>}
     */
    public function undoWhatCanBe(Event $event, SeatingPlan $plan, User $by, array $moves, array $placeGone): array
    {
        $stayed = [];

        $done = $this->acting($event, $plan, $by, null, keepProposal: true, plan: function () use ($moves, $placeGone, &$stayed): Moved {
            $now = $this->chairKeysOf(Vec\map($moves, static fn (array $move): Guest => $move['guest']));
            $there = Vec\filter($moves, static fn (array $move): bool => ($now[$move['guest']->getId()->toRfc4122()] ?? null) === (null === $move['to'] ? null : self::keyOf($move['to'])));
            $moving = Dict\from_keys(Vec\map($there, static fn (array $move): string => $move['guest']->getId()->toRfc4122()), static fn (): bool => true);
            $back = [];

            foreach ($there as $move) {
                $from = $move['from'];
                $gone = Iter\any($placeGone, static fn (Guest $one): bool => $one->getId()->equals($move['guest']->getId()));

                if ($gone || (null !== $from && (!self::mayBeSeated($move['guest']) || !$this->chairFree($from['place'], $from['seat'], $moving)))) {
                    $stayed[] = $move['guest'];

                    continue;
                }

                $back[] = ['guest' => $move['guest'], 'from' => $move['to'], 'to' => $from];
            }

            return new Moved($back, false);
        });

        return [$done, $stayed];
    }

    public static function mayBeSeated(Guest $guest): bool
    {
        if (null !== $guest->getRemovedAt()) {
            return false;
        }

        $host = $guest->getHost();

        if (null !== $host) {
            return !$guest->isNotComingByGuest() && null === $host->getRemovedAt() && GuestReply::NotComing !== $host->getReply();
        }

        return GuestReply::NotComing !== $guest->getReply() && !$guest->isComingWithoutHolder();
    }

    public function nameOf(Guest $guest): string
    {
        return $guest->getFullName() ?? $this->translator->trans('seating.companion_of', ['{name}' => $guest->getHost()?->getFullName() ?? '']);
    }

    /** @return ChairRef */
    public static function refOf(SeatingTable|SeatingRow|SeatingSeat $place, int $seat): array
    {
        return ['kind' => self::kindOf($place), 'id' => $place->getId()->toRfc4122(), 'seat' => $seat];
    }

    /** @return 'table'|'row'|'seat' */
    public static function kindOf(SeatingTable|SeatingRow|SeatingSeat $place): string
    {
        return match (true) {
            $place instanceof SeatingTable => 'table',
            $place instanceof SeatingRow => 'row',
            default => 'seat',
        };
    }

    /** @return list<int> */
    public static function usableChairs(SeatingTable|SeatingRow|SeatingSeat $place): array
    {
        if ($place instanceof SeatingSeat) {
            return $place->isUnusable() ? [] : [1];
        }

        $unusable = $place->getUnusableSeats();

        return Vec\filter(Vec\range(1, $place->getSeats()), static fn (int $seat): bool => !Iter\contains($unusable, $seat));
    }

    /**
     * @param list<Guest> $guests
     *
     * @return array<string, string>
     */
    private function chairKeysOf(array $guests): array
    {
        return Dict\from_entries(Vec\map(
            $this->seatAssignmentRepository->findOfGuests($guests),
            static fn (SeatAssignment $at): array => [$at->getGuest()->getId()->toRfc4122(), self::keyOf(self::chairOf($at))],
        ));
    }

    private function tableOn(SeatingPlan $plan, string $id): SeatingTable
    {
        $table = Uuid::isValid($id) ? $this->entityManager->find(SeatingTable::class, Uuid::fromString($id)) : null;

        return null !== $table && $table->getPlan()->getId()->equals($plan->getId())
            ? $table
            : throw new ApiException(ErrorCode::SeatingTableGone, 'seating.table_gone');
    }

    /**
     * Auto-seat's Accept (sc-4019): `$plan` runs with the plan locked, and the guests it seats keep their proposed chairs, so Undo brings the proposal back.
     *
     * @param callable(): Moved $plan
     */
    public function seatProposed(Event $event, SeatingPlan $seatingPlan, User $by, callable $plan): Moved
    {
        return $this->acting($event, $seatingPlan, $by, null, keepProposal: true, plan: $plan);
    }

    /** @param callable(): Moved $plan a guest it moves leaves Auto-seat's proposal unless `$keepProposal` */
    private function acting(Event $event, SeatingPlan $seatingPlan, User $by, ?Guest $named, callable $plan, bool $keepProposal = false): Moved
    {
        try {
            $done = $this->entityManager->wrapInTransaction(function () use ($seatingPlan, $by, $plan, $keepProposal): Moved {
                $this->entityManager->refresh($seatingPlan, LockMode::PESSIMISTIC_WRITE);
                $done = $plan();

                if (!$keepProposal) {
                    foreach ($this->proposedSeatRepository->findOfGuests(Vec\map($done->moves, static fn (array $move): Guest => $move['guest'])) as $proposed) {
                        $this->entityManager->remove($proposed);
                    }
                }

                $this->settle($done->moves, $by);

                return $done;
            });
        } catch (UniqueConstraintViolationException $taken) {
            throw null === $named ? new ApiException(ErrorCode::SeatingSeatTaken, 'seating.seat_taken', previous: $taken, parameters: ['{name}' => '']) : $this->seatTaken($named, previous: $taken);
        }

        $this->checkInSignal->send($event);
        $this->seatingNumbersPublisher->publish($event);
        $this->realtimePublisher->publish(RealtimeTopic::EventSeating, $event->getId()->toRfc4122(), $this->seatingSerialiser->seating($event, $seatingPlan));
        $this->guestPageSignal->seatingChanged($event);

        return $done;
    }

    /** @param list<Move> $moves leave their chairs and flush first, so a swap or a party never meets itself in a key */
    private function settle(array $moves, User $by): void
    {
        $leaving = $this->seatAssignmentRepository->findOfGuests(Vec\map($moves, static fn (array $move): Guest => $move['guest']));

        foreach ($leaving as $assignment) {
            $this->entityManager->remove($assignment);
        }

        $this->entityManager->flush();

        foreach ($moves as $move) {
            if (null !== $move['to']) {
                $this->entityManager->persist(new SeatAssignment($move['guest'], $move['to']['place'], $move['to']['seat']));
            }

            $this->auditor->record(self::MOVED, 'Guest', $move['guest']->getId(), Actor::User, $by->getId(), $by->getName(), Auditor::diff(
                ['seat' => null === $move['from'] ? null : self::described($move['from'])],
                ['seat' => null === $move['to'] ? null : self::described($move['to'])],
            ));
        }

        $this->entityManager->flush();
    }

    /** @param array<string, mixed> $members `nowAt` is added when a colleague has seated `$guest` (sc-145506) */
    private function seatTaken(Guest $guest, array $members = [], ?Throwable $previous = null): ApiException
    {
        $at = $this->seatAssignmentRepository->findOneOf($guest);

        if (null === $at) {
            return new ApiException(ErrorCode::SeatingSeatTaken, 'seating.seat_taken', previous: $previous, members: $members, parameters: ['{name}' => $this->nameOf($guest)]);
        }

        $place = $at->getPlace();

        return new ApiException(
            ErrorCode::SeatingSeatTaken,
            $place instanceof SeatingRow ? 'seating.seat_taken_seated_row' : 'seating.seat_taken_seated',
            previous: $previous,
            members: [...$members, 'nowAt' => [...self::refOf($place, $at->getSeat()), 'name' => self::placeName($place)]],
            parameters: ['{name}' => $this->nameOf($guest), '{place}' => self::placeName($place)],
        );
    }

    private function refuseUnlessWaiting(Guest $guest): void
    {
        if (!self::mayBeSeated($guest)) {
            throw new ApiException(ErrorCode::SeatingGuestNotWaiting, 'seating.guest_not_waiting', parameters: ['{name}' => $this->nameOf($guest)]);
        }
    }

    /** The named guest of a household coming without them, whose companions are seated as one party led by whichever of them is picked (sc-5223). */
    public static function householdOf(Guest $guest): ?Guest
    {
        $host = $guest->getHost();

        return null !== $host && $host->isComingWithoutHolder() ? $host : null;
    }

    /** @return list<Guest> */
    private function unseatedPartyOf(Guest $guest): array
    {
        $host = $guest->getHost();

        if (null === $host) {
            return $this->unseatedCompanions($guest);
        }

        $household = self::householdOf($guest);

        if (null !== $household) {
            return Vec\filter($this->unseatedCompanions($household), static fn (Guest $one): bool => $one !== $guest);
        }

        if (null !== $guest->getFullName() || GuestReply::Coming !== $host->getReply() || null === $this->seatAssignmentRepository->findOneOf($host)) {
            return [];
        }

        return Vec\filter($this->unseatedCompanions($host), static fn (Guest $one): bool => $one !== $guest && null === $one->getFullName());
    }

    /** @return list<Guest> */
    private function unseatedCompanions(Guest $lead): array
    {
        $companions = Vec\filter($this->guestRepository->findCompanionsOf($lead), self::mayBeSeated(...));
        $seated = Dict\from_entries(Vec\map(
            $this->seatAssignmentRepository->findOfGuests($companions),
            static fn (SeatAssignment $at): array => [$at->getGuest()->getId()->toRfc4122(), true],
        ));

        return Vec\filter($companions, static fn (Guest $one): bool => !Iter\contains_key($seated, $one->getId()->toRfc4122()));
    }

    /** @return array<int, Guest> by seat number, `$leaving`'s chair counted free */
    private function takenAt(SeatingTable|SeatingRow|SeatingSeat $place, ?Guest $leaving): array
    {
        $taken = [];

        foreach ($this->seatAssignmentRepository->findAt($place->getId()) as $at) {
            if (true !== $leaving?->getId()->equals($at->getGuest()->getId())) {
                $taken[$at->getSeat()] = $at->getGuest();
            }
        }

        return $taken;
    }

    /** @return list<int> from `$chair` on, else the first run of neighbouring free chairs clockwise from the top, else the first free ones */
    private function chairsFor(SeatingTable|SeatingRow|SeatingSeat $place, ?Guest $leaving, ?int $chair, Guest $lead, int $count, array $claimed = []): array
    {
        $taken = $this->takenAt($place, $leaving);
        $usable = self::usableChairs($place);
        $free = Vec\filter($usable, static fn (int $seat): bool => !Iter\contains_key($taken, $seat) && !Iter\contains($claimed, $seat));
        $name = self::placeName($place);

        if (null !== $chair) {
            if (!Iter\contains($usable, $chair)) {
                throw ApiException::validation([[
                    'propertyPath' => 'seat',
                    'message' => $this->translator->trans('validation.seating_no_such_chair', ['{name}' => $name]),
                    'code' => ErrorCode::ValidationFailed->value,
                ]]);
            }

            if (Iter\contains_key($taken, $chair)) {
                throw $this->seatTaken($lead, ['takenBy' => $taken[$chair]->getId()->toRfc4122()]);
            }

            $after = Vec\filter($free, static fn (int $seat): bool => $seat >= $chair);
            $free = $place instanceof SeatingTable ? [...$after, ...Vec\filter($free, static fn (int $seat): bool => $seat < $chair)] : $after;
        }

        if ([] === $free) {
            throw new ApiException(ErrorCode::SeatingTableFull, 'seating.table_full', parameters: ['{table}' => $name]);
        }

        if (Iter\count($free) < $count) {
            throw new ApiException(
                ErrorCode::SeatingTableShort,
                'seating.table_short',
                members: ['free' => Iter\count($free), 'party' => $count],
                parameters: ['{table}' => $name, '{free}' => Iter\count($free), '{name}' => $this->nameOf($lead), '{party}' => $count],
            );
        }

        if (null !== $chair) {
            return Vec\take($free, Type\uint()->coerce($count));
        }

        $all = $place instanceof SeatingSeat ? 1 : $place->getSeats();
        $ring = $place instanceof SeatingTable;

        foreach (Vec\range(1, $all) as $start) {
            $run = Vec\map(Vec\range(0, $count - 1), static fn (int $step): int => $ring ? (($start - 1 + $step) % $all) + 1 : $start + $step);

            if (Iter\all($run, static fn (int $seat): bool => Iter\contains($free, $seat))) {
                return $run;
            }
        }

        return Vec\take($free, Type\uint()->coerce($count));
    }

    /** @param list<int> $seats */
    private static function together(SeatingTable|SeatingRow|SeatingSeat $place, array $seats): bool
    {
        if (Iter\count($seats) < 2) {
            return true;
        }

        $all = $place instanceof SeatingSeat ? 1 : $place->getSeats();
        $ring = $place instanceof SeatingTable;

        foreach (Vec\range(1, Iter\count($seats) - 1) as $index) {
            $next = $seats[$index - 1] + 1;
            $next = $ring && $next > $all ? 1 : $next;

            if ($seats[$index] !== $next) {
                return false;
            }
        }

        return true;
    }

    /** @param array<string, bool> $moving guests whose own chairs are given up in the same step */
    private function chairFree(SeatingTable|SeatingRow|SeatingSeat $place, int $seat, array $moving): bool
    {
        if (!Iter\contains(self::usableChairs($place), $seat)) {
            return false;
        }

        foreach ($this->seatAssignmentRepository->findAt($place->getId()) as $at) {
            if ($at->getSeat() === $seat && !Iter\contains_key($moving, $at->getGuest()->getId()->toRfc4122())) {
                return false;
            }
        }

        return true;
    }

    /** @return Chair */
    private static function chairOf(SeatAssignment $at): array
    {
        return ['place' => $at->getPlace(), 'seat' => $at->getSeat()];
    }

    /** @param Chair $chair */
    private static function keyOf(array $chair): string
    {
        return $chair['place']->getId()->toRfc4122() . '#' . $chair['seat'];
    }

    /** @param Chair $chair */
    private static function described(array $chair): string
    {
        return self::placeName($chair['place']) . ' #' . $chair['seat'];
    }

    public static function placeName(SeatingTable|SeatingRow|SeatingSeat $place): string
    {
        return $place instanceof SeatingRow ? $place->getLabel() : $place->getName();
    }

    public function placeIn(SeatingPlan $plan, string $kind, string $id): SeatingTable|SeatingRow|SeatingSeat
    {
        $class = match ($kind) {
            'table' => SeatingTable::class,
            'row' => SeatingRow::class,
            default => SeatingSeat::class,
        };
        $place = Uuid::isValid($id) ? $this->entityManager->find($class, Uuid::fromString($id)) : null;

        if (!$place instanceof SeatingTable && !$place instanceof SeatingRow && !$place instanceof SeatingSeat || !$place->getPlan()->getId()->equals($plan->getId())) {
            throw ApiException::notFound('seating.no_such_item');
        }

        return $place;
    }
}
