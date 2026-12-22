<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Menu\Interfaces\ServingStationsInterface;
use App\Domain\Staff\RosterNames;
use App\Domain\Staff\Station\ServiceTables;
use App\Entity\Event;
use App\Entity\SeatingSection;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\Permission;
use App\Enum\ServicePlace;
use App\Http\Access\Grants;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingSectionRepository;
use App\Repository\StaffMemberRepository;
use Psl\Iter;
use Psl\Vec;

/** Floor (sc-4021) and the room (sc-4026): every course's read as the caller sees it, the sections they are on, the floor lead who puts people on one, each table's wait and Behind, and the caller's plates per trip for Next (sc-1361). The client works each table's word out of the reads. */
final readonly class FloorRead
{
    public function __construct(
        private ServingStationsInterface $servingStations,
        private ServiceRead $serviceRead,
        private GuestRequests $guestRequests,
        private ServiceTables $serviceTables,
        private SeatingPlanRepository $seatingPlanRepository,
        private SeatingSectionRepository $seatingSectionRepository,
        private StaffMemberRepository $staffMemberRepository,
        private RoomWaits $roomWaits,
        private ServiceSteps $serviceSteps,
        private RosterNames $rosterNames,
        private QueueOrders $queueOrders,
    ) {
    }

    public function of(Event $event, Grants $grants, User $user): array
    {
        $grants->requireServiceAt(ServicePlace::Floor);
        $viewer = ['grants' => $grants, 'user' => $user];
        $plan = $this->seatingPlanRepository->findOneForEvent($event);
        $sections = null === $plan ? [] : $this->seatingSectionRepository->findInPlan($plan);
        // ponytail: one read per course, each built in full; a read of the fired courses alone if a long menu shows up in the timings.
        $courses = Vec\map($this->servingStations->of($event)['courses'], fn (array $entry): array => $this->serviceRead->of($entry['course'], $viewer));
        $lead = Iter\search($this->staffMemberRepository->findOnEvent($event), static fn (StaffMember $one): bool => $one->isFloorLead());

        return [
            'event' => $event->getName(),
            'courses' => $courses,
            // Each course's read has the tables; with no course yet, only this does (sc-4026).
            'tables' => [] === $courses ? $this->serviceRead->seated($event, $viewer) : [],
            'yours' => Vec\map(
                Vec\filter($sections, fn (SeatingSection $section): bool => $this->serviceTables->isOn($section, $user)),
                fn (SeatingSection $section): array => ['id' => $section->getId()->toRfc4122(), 'name' => $section->getName(), 'asWell' => $this->serviceTables->isOnAsWell($section, $user)],
            ),
            'floorLead' => $lead?->getFullName(),
            'you' => $user->getId()->toRfc4122(),
            'yourName' => $this->rosterNames->of($event)($user),
            'leadsFloor' => null !== $lead && $this->rosterNames->isTheirs($event, $user)($lead),
            'platesPerTrip' => $this->serviceSteps->platesPerTrip($event, $user),
            'requests' => $this->guestRequests->of($event, $grants, $user),
            'manage' => $grants->holds(Permission::ServiceManage),
            'room' => $this->roomWaits->of($event, $grants->holds(Permission::ServiceManage)),
            'queues' => $this->queueOrders->of($event),
        ];
    }
}
