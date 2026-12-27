<?php

declare(strict_types=1);

namespace App\Domain\Service\Team;

use App\Domain\Menu\Interfaces\ServingStationsInterface;
use App\Domain\Service\ServingTables;
use App\Domain\Staff\RosterNames;
use App\Domain\Staff\Station\StationSerialiser;
use App\Domain\Staff\WhosHere\Model\WhosHerePlace;
use App\Domain\Staff\WhosHere\WhosHereReader;
use App\Entity\Event;
use App\Entity\SeatingSection;
use App\Entity\ServiceTray;
use App\Entity\StaffMember;
use App\Entity\StaffStation;
use App\Entity\User;
use App\Enum\ServicePlace;
use App\Http\Access\Interfaces\MembershipDirectoryInterface;
use App\Repository\ServiceTrayRepository;
use App\Repository\StaffMemberRepository;
use Psl\Iter;
use Psl\Vec;

/**
 * Team (sc-36034): tonight's sections in the seating plan's order, then the kitchen in the walking order, the Pass first, each with who is on it; and the people in Here, each with the stations they are on and the ones their access works.
 *
 * @phpstan-type Place array{id: string, kind: 'section'|'kitchen', name: string}
 */
final readonly class TeamBoard
{
    public function __construct(
        private StationSerialiser $stationSerialiser,
        private ServingStationsInterface $servingStations,
        private StaffMemberRepository $staffMemberRepository,
        private WhosHereReader $whosHereReader,
        private RosterNames $rosterNames,
        private MembershipDirectoryInterface $membershipDirectory,
        private ServiceTrayRepository $serviceTrayRepository,
        private ServingTables $servingTables,
    ) {
    }

    /** @return list<Place> */
    public function places(Event $event): array
    {
        return [
            ...Vec\map($this->stationSerialiser->sections($event), static fn (SeatingSection $section): array => ['id' => $section->getId()->toRfc4122(), 'kind' => 'section', 'name' => $section->getName()]),
            ...Vec\map($this->servingStations->of($event)['stops'], static fn (array $stop): array => ['id' => $stop['id'], 'kind' => 'kitchen', 'name' => $stop['name']]),
        ];
    }

    /** @return list<StaffStation> their own station, then the one As well added */
    public static function stationsOf(StaffMember $person): array
    {
        return Vec\filter_nulls([$person->getStation(), $person->getAsWellStation()]);
    }

    /** The id Team names a station by: a section's own id for a section, as the seating plan has it. */
    public static function idOf(StaffStation $station): string
    {
        return ($station->getSection() ?? $station)->getId()->toRfc4122();
    }

    /** Whether the account they work with opens the half of the service the place is in (sc-4002); someone with no account works neither. */
    public function works(StaffMember $person, string $kind): bool
    {
        return Iter\contains($this->halvesOf($person, $this->rosterNames->accountOf($person->getEvent())($person)), $kind);
    }

    /** @return list<'section'|'kitchen'> */
    private function halvesOf(StaffMember $person, ?User $account): array
    {
        $event = $person->getEvent();
        $grants = null === $account ? null : $this->membershipDirectory->grantsOnEvent($account, $event->getOrganisation()->getId(), $event->getId());

        return null === $grants ? [] : Vec\filter(['section', 'kitchen'], static fn (string $kind): bool => $grants->servesAt('section' === $kind ? ServicePlace::Floor : ServicePlace::Pass));
    }

    /** @return array<string, mixed> */
    public function of(Event $event, User $viewer): array
    {
        $places = $this->places($event);
        $roster = $this->staffMemberRepository->findOnEvent($event);
        $isViewer = $this->rosterNames->isTheirs($event, $viewer);
        $accountOf = $this->rosterNames->accountOf($event);
        $trays = $this->openTraysByWaiter($event);
        $ref = static fn (StaffStation $station): array => ['id' => self::idOf($station), 'name' => $station->getSection()?->getName() ?? $station->getName()];
        $on = static fn (string $id): array => Vec\filter($roster, static fn (StaffMember $one): bool => Iter\any(self::stationsOf($one), static fn (StaffStation $station): bool => self::idOf($station) === $id));

        return [
            'places' => Vec\map($places, static fn (array $place): array => $place + [
                'people' => Vec\map($on($place['id']), static fn (StaffMember $one): array => [
                    'id' => $one->getId()->toRfc4122(),
                    'name' => $one->getFullName(),
                    'you' => $isViewer($one),
                    'stations' => Vec\map(self::stationsOf($one), $ref),
                ]),
            ]),
            'here' => Vec\map(
                Vec\sort_by($this->whosHereReader->here($event), static fn (WhosHerePlace $one): string => $one->person->getFullName()),
                function (WhosHerePlace $one) use ($event, $isViewer, $accountOf, $ref, $trays): array {
                    $person = $one->person;
                    $account = $accountOf($person);

                    return [
                        'id' => $person->getId()->toRfc4122(),
                        'name' => $person->getFullName(),
                        'you' => $isViewer($person),
                        'stations' => Vec\map(self::stationsOf($person), $ref),
                        'works' => $this->halvesOf($person, $account),
                        'tray' => $this->startedTray($event, null === $account ? null : $trays[$account->getId()->toRfc4122()] ?? null),
                    ];
                },
            ),
        ];
    }

    /** @return array<string, ServiceTray> each waiter's oldest tray still to finish, by their account's id, in one query */
    private function openTraysByWaiter(Event $event): array
    {
        $byWaiter = [];

        foreach ($this->serviceTrayRepository->findOpenOn($event) as $tray) {
            $waiter = $tray->getWaiter();

            if (null !== $waiter) {
                $byWaiter[$waiter->getId()->toRfc4122()] ??= $tray;
            }
        }

        return $byWaiter;
    }

    /** @return array{table: string}|null the tray they started and haven't finished, which stays theirs after Instead */
    private function startedTray(Event $event, ?ServiceTray $tray): ?array
    {
        if (null === $tray) {
            return null;
        }

        return ['table' => $this->servingTables->find($event, $tray->getTableKey())?->name ?? $tray->getTableKey()];
    }
}
