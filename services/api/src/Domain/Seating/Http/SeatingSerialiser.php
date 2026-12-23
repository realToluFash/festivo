<?php

declare(strict_types=1);

namespace App\Domain\Seating\Http;

use App\Domain\Seating\AutoSeat\ProposalReader;
use App\Domain\Seating\GuestSeater;
use App\Domain\Seating\Numbers\SeatingTally;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\ProposedSeat;
use App\Entity\SeatAssignment;
use App\Entity\SeatingFeature;
use App\Entity\SeatingPlan;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingSection;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\GuestReply;
use App\Enum\MeasurementSystem;
use App\Enum\NeedKind;
use App\Enum\Permission;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Repository\GuestRepository;
use App\Repository\SeatAssignmentRepository;
use App\Repository\SeatingFeatureRepository;
use App\Repository\SeatingRowRepository;
use App\Repository\SeatingSeatRepository;
use App\Repository\SeatingSectionRepository;
use App\Repository\SeatingTableRepository;
use App\Repository\TableSharingRepository;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/**
 * The plan and who sits where (sc-4013): each place's `seated` by seat number, and every guest who may be seated, with their chair or none. Its counts are the room in numbers (sc-103).
 *
 * @phpstan-import-type Breakdown from SeatingTally
 */
final readonly class SeatingSerialiser
{
    public function __construct(
        private SeatingSectionRepository $seatingSectionRepository,
        private SeatingTableRepository $seatingTableRepository,
        private SeatingRowRepository $seatingRowRepository,
        private SeatingSeatRepository $seatingSeatRepository,
        private SeatAssignmentRepository $seatAssignmentRepository,
        private GuestRepository $guestRepository,
        private TableSharingRepository $tableSharingRepository,
        private SeatingFeatureRepository $seatingFeatureRepository,
        private ProposalReader $proposalReader,
        private MembershipDirectoryInterface $membershipDirectory,
    ) {
    }

    /** @return array<string, mixed> */
    public function forViewer(Event $event, ?SeatingPlan $plan, User $viewer): array
    {
        $grants = $this->membershipDirectory->grantsOnEvent($viewer, $event->getOrganisation()->getId(), $event->getId());

        return $this->answer($event, $plan, true === $grants?->allows(Permission::SeatingManage) && $grants->allows(Permission::GuestsManage));
    }

    /** @return array<string, mixed> */
    public function seating(Event $event, ?SeatingPlan $plan): array
    {
        return $this->answer($event, $plan, false);
    }

    /** @return array<string, mixed> */
    private function answer(Event $event, ?SeatingPlan $plan, bool $canReadAccessRequests): array
    {
        return [
            'measurementSystem' => MeasurementSystem::forTerritory($event->getOrganisation()->getCountryCode())->value,
            'plan' => null === $plan ? null : $this->plan($event, $plan, $canReadAccessRequests),
        ];
    }

    /** @return array<string, mixed> */
    private function plan(Event $event, SeatingPlan $plan, bool $canReadAccessRequests): array
    {
        $sections = $this->seatingSectionRepository->findInPlan($plan);
        $tables = $this->seatingTableRepository->findInPlan($plan);
        $rows = $this->seatingRowRepository->findInPlan($plan);
        $singleSeats = $this->seatingSeatRepository->findInPlan($plan);
        $assignments = $this->seatAssignmentRepository->findInPlan($plan);
        $seated = static fn (SeatingTable|SeatingRow|SeatingSeat $place): array => Vec\map(
            Vec\filter($assignments, static fn (SeatAssignment $at): bool => $at->getPlaceId()->equals($place->getId())),
            static fn (SeatAssignment $at): array => ['seat' => $at->getSeat(), 'guestId' => $at->getGuest()->getId()->toRfc4122()],
        );
        $tally = SeatingTally::of($sections, $tables, $rows, $singleSeats, $assignments);
        $waiting = Vec\filter($this->guestRepository->findOnList($event), GuestSeater::mayBeSeated(...));
        $chairs = Dict\from_entries(Vec\map($assignments, static fn (SeatAssignment $at): array => [
            $at->getGuest()->getId()->toRfc4122(),
            ['kind' => GuestSeater::kindOf($at->getPlace()), 'id' => $at->getPlaceId()->toRfc4122(), 'seat' => $at->getSeat()],
        ]));

        return [
            'id' => $plan->getId()->toRfc4122(),
            'roomName' => $plan->getRoomName(),
            'widthCm' => $plan->getWidthCm(),
            'lengthCm' => $plan->getLengthCm(),
            'version' => $plan->getVersion(),
            'changedBy' => $plan->getChangedBy()?->getName(),
            'sharing' => $this->sharing($event, $plan),
            'sections' => Vec\map_with_key($sections, static fn (int $at, SeatingSection $section): array => [...self::section($section), ...self::contents($tally['sections'][$at]['counts'])]),
            'tables' => Vec\map($tables, static fn (SeatingTable $table): array => [...self::table($table), 'seated' => $seated($table)]),
            'rows' => Vec\map($rows, static fn (SeatingRow $row): array => [...self::row($row), 'seated' => $seated($row)]),
            'singleSeats' => Vec\map($singleSeats, static fn (SeatingSeat $seat): array => [...self::singleSeat($seat), 'seated' => $seated($seat)]),
            'features' => Vec\map($this->seatingFeatureRepository->findInPlan($plan), self::feature(...)),
            'guests' => Vec\map(
                $waiting,
                static fn (Guest $guest): array => self::guest($guest, $chairs[$guest->getId()->toRfc4122()] ?? null, $canReadAccessRequests),
            ),
            'proposal' => $this->proposal($event, $tables, $assignments, $waiting),
            'withoutSection' => self::contents($tally['noSection']),
            'counts' => [
                'sections' => Iter\count($sections),
                'tables' => $tally['plan']['tables'],
                'rows' => $tally['plan']['rows'],
                'singleSeats' => $tally['plan']['singleSeats'],
                'seatedGuests' => $tally['plan']['taken'] + $tally['plan']['heldForCompanion'],
            ],
        ];
    }

    /**
     * A companion's `reply` is their lead's, and `fullName` is null for a companion with no name yet (a Held chair); `household` names the named guest a household is coming without, who is not in the list (sc-5223); `seat` is null while Without a seat.
     *
     * @param ?array{kind: string, id: string, seat: int} $seat
     *
     * @return array<string, mixed>
     */
    private static function guest(Guest $guest, ?array $seat, bool $canReadAccessRequests): array
    {
        $lead = $guest->getHost() ?? $guest;
        $request = $canReadAccessRequests ? $guest->getOther(NeedKind::Access) : null;

        return [
            'id' => $guest->getId()->toRfc4122(),
            'fullName' => $guest->getFullName(),
            'leadId' => $guest->getHost()?->getId()->toRfc4122(),
            'household' => GuestSeater::householdOf($guest)?->getFullName(),
            'position' => $guest->getPosition(),
            'reply' => ($lead->getReply() ?? GuestReply::NoReply)->value,
            'groupId' => $lead->getGroup()?->getId()->toRfc4122(),
            'groupName' => $lead->getGroup()?->getName(),
            'seat' => $seat,
            ...((null === $request || '' === $request) ? [] : ['accessRequest' => $request]),
        ];
    }

    /**
     * Auto-seat's proposal (sc-4019), null when there is none or nothing is left in it: each table's proposed chairs, apart from `seated`, so a proposed chair reads as free; `changed` when Accept is refused; `leftOver` names each party's lead and why.
     *
     * @param list<SeatingTable>   $tables
     * @param list<SeatAssignment> $assignments
     * @param list<Guest>          $waiting
     *
     * @return ?array<string, mixed>
     */
    private function proposal(Event $event, array $tables, array $assignments, array $waiting): ?array
    {
        $standing = $this->proposalReader->standing($event, $tables, $assignments, $waiting);

        if (null === $standing) {
            return null;
        }

        return [
            'by' => $standing['proposal']->getProposedByName(),
            'at' => $standing['proposal']->getProposedAt()->setTimezone(new DateTimeZone($event->getTimeZone()))->format(\DATE_ATOM),
            'tables' => Vec\map($standing['tables'], static fn (array $one): array => [
                'tableId' => $one['table']->getId()->toRfc4122(),
                'changed' => $one['changed'],
                'seats' => Vec\map($one['seats'], static fn (ProposedSeat $row): array => ['seat' => $row->getSeat(), 'guestId' => $row->getGuest()->getId()->toRfc4122()]),
            ]),
            'leftOver' => $standing['leftOver'],
        ];
    }

    /** @return array{sharedAt: ?string, shareBy: ?string} sharedAt at the offset in force in the event's zone, shareBy a day in it (sc-4022) */
    private function sharing(Event $event, SeatingPlan $plan): array
    {
        $sharing = $this->tableSharingRepository->findOneForPlan($plan);

        return [
            'sharedAt' => $sharing?->getSharedAt()?->setTimezone(new DateTimeZone($event->getTimeZone()))->format(\DATE_ATOM),
            'shareBy' => $sharing?->getShareBy()?->format('Y-m-d'),
        ];
    }

    /** @return array<string, mixed> */
    private static function section(SeatingSection $section): array
    {
        return [
            'id' => $section->getId()->toRfc4122(),
            'name' => $section->getName(),
            'colour' => $section->getColour()->value,
            'version' => $section->getVersion(),
        ];
    }

    /**
     * @param Breakdown $counts a section's, or no section's (sc-103)
     *
     * @return array{tables: int, rows: int, singleSeats: int, seats: int}
     */
    private static function contents(array $counts): array
    {
        return ['tables' => $counts['tables'], 'rows' => $counts['rows'], 'singleSeats' => $counts['singleSeats'], 'seats' => $counts['seats']];
    }

    /**
     * A round or cocktail table's `widthCm` and `lengthCm` are both its diameter; `xCm` and `yCm` are its centre from the room's top left corner.
     *
     * @return array<string, mixed>
     */
    private static function table(SeatingTable $table): array
    {
        return [
            'id' => $table->getId()->toRfc4122(),
            'name' => $table->getName(),
            'sectionId' => $table->getSection()?->getId()->toRfc4122(),
            'shape' => $table->getShape()->value,
            'seats' => $table->getSeats(),
            'widthCm' => $table->getWidthCm(),
            'lengthCm' => $table->getLengthCm(),
            'endSeats' => $table->getEndSeats(),
            'rotation' => $table->getRotation(),
            'xCm' => $table->getXCm(),
            'yCm' => $table->getYCm(),
            'unusableSeats' => $table->getUnusableSeats(),
            'wheelchairSpaces' => $table->getWheelchairSpaces(),
            'version' => $table->getVersion(),
            'changedBy' => $table->getChangedBy()?->getName(),
        ];
    }

    /**
     * Seat 1 is on the left of a guest sitting in the row and facing the front; `xCm` and `yCm` are the row's centre, and `rotation` turns it clockwise about it.
     *
     * @return array<string, mixed>
     */
    private static function row(SeatingRow $row): array
    {
        return [
            'id' => $row->getId()->toRfc4122(),
            'label' => $row->getLabel(),
            'sectionId' => $row->getSection()?->getId()->toRfc4122(),
            'seats' => $row->getSeats(),
            'spacingCm' => $row->getSpacingCm(),
            'rotation' => $row->getRotation(),
            'xCm' => $row->getXCm(),
            'yCm' => $row->getYCm(),
            'unusableSeats' => $row->getUnusableSeats(),
            'version' => $row->getVersion(),
            'changedBy' => $row->getChangedBy()?->getName(),
        ];
    }

    /**
     * A stage, bar, exit or the like, holding nobody (sc-4010); `xCm` and `yCm` are its centre, and `rotation` turns it clockwise about it.
     *
     * @return array<string, mixed>
     */
    private static function feature(SeatingFeature $feature): array
    {
        return [
            'id' => $feature->getId()->toRfc4122(),
            'kind' => $feature->getKind()->value,
            'name' => $feature->getName(),
            'shape' => $feature->getShape()->value,
            'widthCm' => $feature->getWidthCm(),
            'lengthCm' => $feature->getLengthCm(),
            'rotation' => $feature->getRotation(),
            'xCm' => $feature->getXCm(),
            'yCm' => $feature->getYCm(),
            'version' => $feature->getVersion(),
            'changedBy' => $feature->getChangedBy()?->getName(),
        ];
    }

    /** @return array<string, mixed> */
    private static function singleSeat(SeatingSeat $seat): array
    {
        return [
            'id' => $seat->getId()->toRfc4122(),
            'name' => $seat->getName(),
            'sectionId' => $seat->getSection()?->getId()->toRfc4122(),
            'xCm' => $seat->getXCm(),
            'yCm' => $seat->getYCm(),
            'unusable' => $seat->isUnusable(),
            'version' => $seat->getVersion(),
            'changedBy' => $seat->getChangedBy()?->getName(),
        ];
    }
}
