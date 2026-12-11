<?php

declare(strict_types=1);

namespace App\Domain\Seating\AutoSeat;

use App\Domain\Seating\FloorGeometry;
use App\Domain\Seating\GuestSeater;
use App\Domain\Seating\Http\SeatingSerialiser;
use App\Domain\Seating\Moved;
use App\Domain\Seating\SeatingNotes;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\ProposedSeat;
use App\Entity\SeatAssignment;
use App\Entity\SeatingNote;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Entity\SeatProposal;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\GuestReply;
use App\Enum\RealtimeTopic;
use App\Enum\SeatingNoteKind;
use App\Enum\TableShape;
use App\Http\Exception\ApiException;
use App\Realtime\RealtimePublisher;
use App\Repository\GuestRepository;
use App\Repository\ProposedSeatRepository;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingFeatureRepository;
use App\Repository\SeatingTableRepository;
use App\Repository\SeatProposalRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/**
 * @phpstan-import-type Party from GroupSeatPlanner
 * @phpstan-import-type Table from GroupSeatPlanner
 * @phpstan-import-type Standing from ProposalReader
 */
final readonly class AutoSeater
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private SeatingTableRepository $seatingTableRepository,
        private SeatAssignmentRepository $seatAssignmentRepository,
        private SeatingFeatureRepository $seatingFeatureRepository,
        private GuestRepository $guestRepository,
        private SeatingNotes $seatingNotes,
        private SeatProposalRepository $seatProposalRepository,
        private ProposedSeatRepository $proposedSeatRepository,
        private ProposalReader $proposalReader,
        private GuestSeater $guestSeater,
        private SeatingSerialiser $seatingSerialiser,
        private RealtimePublisher $realtimePublisher,
        private ClockInterface $clock,
    ) {
    }

    /** @return array{guests: int, tables: int, leftOver: int} */
    public function propose(Event $event, SeatingPlan $plan, User $by): array
    {
        $done = $this->entityManager->wrapInTransaction(function () use ($event, $plan, $by): array {
            $this->entityManager->refresh($plan, LockMode::PESSIMISTIC_WRITE);
            $old = $this->seatProposalRepository->findOneForEvent($event);

            if (null !== $old) {
                $this->entityManager->remove($old);
                $this->entityManager->flush();
            }

            $tables = FloorGeometry::inReadingOrder($this->seatingTableRepository->findInPlan($plan));
            $assignments = $this->seatAssignmentRepository->findInPlan($plan);
            $waiting = Vec\filter($this->guestRepository->findOnList($event), GuestSeater::mayBeSeated(...));
            $proposed = GroupSeatPlanner::propose($this->tablesFor($plan, $tables, $assignments), $this->partiesFor($event, $waiting, $assignments));
            $proposal = new SeatProposal(
                $event,
                $plan,
                $by->getName(),
                $this->clock->now(),
                $proposed['left'],
                Dict\from_entries(Vec\map($tables, static fn (SeatingTable $table): array => [$table->getId()->toRfc4122(), ProposalReader::stamp($table, $assignments)])),
            );
            $this->entityManager->persist($proposal);
            $tableOf = Dict\from_entries(Vec\map($tables, static fn (SeatingTable $table): array => [$table->getId()->toRfc4122(), $table]));
            $guestOf = Dict\from_entries(Vec\map($waiting, static fn (Guest $guest): array => [$guest->getId()->toRfc4122(), $guest]));

            foreach ($proposed['placed'] as $one) {
                $this->entityManager->persist(new ProposedSeat($proposal, $tableOf[$one['tableId']], $one['seat'], $guestOf[$one['guestId']]));
            }

            $this->entityManager->flush();

            return [
                'guests' => Iter\count($proposed['placed']),
                'tables' => Iter\count(Vec\unique(Vec\map($proposed['placed'], static fn (array $one): string => $one['tableId']))),
                'leftOver' => Iter\reduce($proposed['left'], static fn (int $sum, array $one): int => $sum + $one['size'], 0),
            ];
        });

        $this->told($event, $plan);

        return $done;
    }

    /** @param ?list<string> $tableIds every table when null */
    public function accept(Event $event, SeatingPlan $plan, User $by, ?array $tableIds): Accepted
    {
        $accepted = [];
        $refused = [];

        $moved = $this->guestSeater->seatProposed($event, $plan, $by, function () use ($event, $plan, $tableIds, &$accepted, &$refused): Moved {
            $standing = $this->standing($event, $plan);
            $chosen = null === $tableIds
                ? $standing['tables']
                : Vec\filter($standing['tables'], static fn (array $one): bool => Iter\contains($tableIds, $one['table']->getId()->toRfc4122()));

            if ([] === $chosen) {
                throw new ApiException(ErrorCode::SeatingNoProposal, 'seating.no_proposal');
            }

            $moves = [];

            foreach ($chosen as $one) {
                if ($one['changed']) {
                    $refused[] = $one['table'];

                    continue;
                }

                $accepted[] = $one['table'];

                foreach ($one['seats'] as $row) {
                    $moves[] = ['guest' => $row->getGuest(), 'from' => null, 'to' => ['place' => $one['table'], 'seat' => $row->getSeat()]];
                }
            }

            if (null !== $tableIds && [] === $accepted) {
                throw new ApiException(ErrorCode::SeatingProposalChanged, 'seating.proposal_changed', parameters: ['{table}' => $refused[0]->getName()]);
            }

            return new Moved($moves, false);
        });

        return new Accepted($moved, $accepted, $refused);
    }

    /** @param ?list<string> $tableIds the whole proposal when null */
    public function discard(Event $event, SeatingPlan $plan, ?array $tableIds): void
    {
        $this->entityManager->wrapInTransaction(function () use ($event, $plan, $tableIds): void {
            $this->entityManager->refresh($plan, LockMode::PESSIMISTIC_WRITE);
            $proposal = $this->seatProposalRepository->findOneForEvent($event);

            if (null === $proposal) {
                return;
            }

            if (null === $tableIds) {
                $this->entityManager->remove($proposal);
            } else {
                foreach ($this->proposedSeatRepository->findIn($proposal) as $row) {
                    if (Iter\contains($tableIds, $row->getTable()->getId()->toRfc4122())) {
                        $this->entityManager->remove($row);
                    }
                }
            }

            $this->entityManager->flush();
        });

        $this->told($event, $plan);
    }

    /** @return Standing */
    private function standing(Event $event, SeatingPlan $plan): array
    {
        $waiting = Vec\filter($this->guestRepository->findOnList($event), GuestSeater::mayBeSeated(...));

        return $this->proposalReader->standing($event, $this->seatingTableRepository->findInPlan($plan), $this->seatAssignmentRepository->findInPlan($plan), $waiting)
            ?? throw new ApiException(ErrorCode::SeatingNoProposal, 'seating.no_proposal');
    }

    /**
     * @param list<SeatingTable>   $tables      in reading order
     * @param list<SeatAssignment> $assignments
     *
     * @return list<Table>
     */
    private function tablesFor(SeatingPlan $plan, array $tables, array $assignments): array
    {
        $features = $this->seatingFeatureRepository->findInPlan($plan);

        return Vec\map($tables, static function (SeatingTable $table) use ($assignments, $features): array {
            $there = Vec\filter($assignments, static fn (SeatAssignment $at): bool => $at->getPlaceId()->equals($table->getId()));
            $taken = Vec\map($there, static fn (SeatAssignment $at): int => $at->getSeat());

            return [
                'id' => $table->getId()->toRfc4122(),
                'free' => Vec\filter(GuestSeater::usableChairs($table), static fn (int $seat): bool => !Iter\contains($taken, $seat)),
                'seats' => $table->getSeats(),
                'wraps' => TableShape::Head !== $table->getShape(),
                'wheelchair' => $table->getWheelchairSpaces(),
                'nearExit' => ExitReach::near($table, $features),
                'seated' => Vec\map($there, static fn (SeatAssignment $at): string => $at->getGuest()->getId()->toRfc4122()),
            ];
        });
    }

    /**
     * @param list<Guest>          $waiting     every guest who may be seated
     * @param list<SeatAssignment> $assignments
     *
     * @return list<Party>
     */
    private function partiesFor(Event $event, array $waiting, array $assignments): array
    {
        $seated = Dict\from_entries(Vec\map($assignments, static fn (SeatAssignment $at): array => [$at->getGuest()->getId()->toRfc4122(), true]));
        $leadOf = static fn (Guest $guest): Guest => $guest->getHost() ?? $guest;
        $without = Vec\filter(
            $waiting,
            static fn (Guest $guest): bool => !Iter\contains_key($seated, $guest->getId()->toRfc4122()) && GuestReply::Coming === $leadOf($guest)->getReply(),
        );
        $byLead = Dict\group_by(
            Vec\sort($without, static fn (Guest $a, Guest $b): int => [$leadOf($a)->getPosition(), null === $a->getHost() ? 0 : 1, $a->getPosition()] <=> [$leadOf($b)->getPosition(), null === $b->getHost() ? 0 : 1, $b->getPosition()]),
            static fn (Guest $guest): string => $leadOf($guest)->getId()->toRfc4122(),
        );
        $notes = $this->seatingNotes->on($event);
        $access = $this->seatingNotes->roomAccessOf($without);

        return Vec\values(Vec\map_with_key($byLead, static function (string $lead, array $members) use ($leadOf, $notes, $access): array {
            $ids = Vec\map($members, static fn (Guest $guest): string => $guest->getId()->toRfc4122());
            $others = static fn (SeatingNoteKind $kind): array => Vec\values(Vec\unique(Vec\filter_nulls(Vec\map($notes, static function (SeatingNote $note) use ($ids, $kind): ?string {
                if ($note->getKind() !== $kind) {
                    return null;
                }

                $one = $note->getGuest()->getId()->toRfc4122();
                $other = $note->getOtherGuest()->getId()->toRfc4122();

                return match (true) {
                    Iter\contains($ids, $one) && !Iter\contains($ids, $other) => $other,
                    Iter\contains($ids, $other) && !Iter\contains($ids, $one) => $one,
                    default => null,
                };
            }))));

            return [
                'lead' => $lead,
                'members' => $ids,
                'group' => $leadOf($members[0])->getGroup()?->getId()->toRfc4122(),
                'apart' => $others(SeatingNoteKind::Apart),
                'together' => $others(SeatingNoteKind::Together),
                'exit' => Iter\any($ids, static fn (string $id): bool => Iter\contains($access[$id] ?? [], 'near_exit')),
                'wheelchair' => Vec\filter($ids, static fn (string $id): bool => Iter\contains($access[$id] ?? [], 'wheelchair_space')),
            ];
        }));
    }

    private function told(Event $event, SeatingPlan $plan): void
    {
        $this->realtimePublisher->publish(RealtimeTopic::EventSeating, $event->getId()->toRfc4122(), $this->seatingSerialiser->seating($event, $plan));
    }
}
