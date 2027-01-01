<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Menu\Interfaces\ServingStationsInterface;
use App\Domain\Service\Model\ServingTable;
use App\Domain\Staff\RosterNames;
use App\Domain\Staff\Station\ServiceTables;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MenuCourse;
use App\Entity\SeatingSection;
use App\Entity\ServiceFiring;
use App\Entity\ServiceItem;
use App\Entity\ServicePlate;
use App\Entity\ServiceTray;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\ItemState;
use App\Enum\OwedReason;
use App\Enum\PlateStage;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingSectionRepository;
use App\Repository\ServiceFiringRepository;
use App\Repository\ServiceItemRepository;
use App\Repository\ServicePlateRepository;
use App\Repository\ServiceRunRepository;
use App\Repository\ServiceTrayRepository;
use App\Repository\UserRepository;
use Closure;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/**
 * @phpstan-type SectionFigures array{section: SeatingSection, people: list<StaffMember>, due: int, served: int, toServe: int, onTray: int}
 * @phpstan-type KitchenItem array{key: string, name: ?string, stop: ?array{id: string, name: string}, people: list<string>, state: ItemState, readyIn: ?int, waiting: int, heldUpMinutes: ?int, course: ?array{id: string, name: string}, runOut: ?array{at: string, by: ?array{id: string, name: string}}}
 * @phpstan-type Figures array{course: MenuCourse, counts: array{due: int, served: int, onTray: int, kitchen: int, choice: int, toServe: int, notHere: int}, sections: list<SectionFigures>, kitchen: list<KitchenItem>, trays: list<ServiceTray>, plates: list<ServicePlate>, alerts: list<array<string, mixed>>, accountOf: Closure(StaffMember): ?User, nameOf: Closure(?User): string}
 */
final readonly class CourseFigures
{
    public const int HELD_UP_MINUTES = 15;

    public function __construct(
        private ServiceRunRepository $serviceRunRepository,
        private ServingTables $servingTables,
        private ServingStationsInterface $servingStations,
        private ServiceTables $serviceTables,
        private SeatingPlanRepository $seatingPlanRepository,
        private SeatingSectionRepository $seatingSectionRepository,
        private ServicePlateRepository $servicePlateRepository,
        private ServiceItemRepository $serviceItemRepository,
        private ServiceTrayRepository $serviceTrayRepository,
        private ServiceFiringRepository $serviceFiringRepository,
        private GuestNeedsRecord $guestNeedsRecord,
        private TrayRead $trayRead,
        private RosterNames $rosterNames,
        private UserRepository $userRepository,
        private RunOuts $runOuts,
    ) {
    }

    /** @return Figures|null the current course's, for How it's going (sc-34107); null until service is on a course */
    public function of(Event $event, DateTimeImmutable $now): ?array
    {
        $course = $this->serviceRunRepository->findOneOf($event)?->getCourse();

        if (null === $course) {
            return null;
        }

        $courseId = $course->getId()->toRfc4122();
        $tables = $this->servingTables->of($event);
        $stations = $this->servingStations->of($event);
        $passId = $stations['stops'][0]['id'];
        $stopOf = TrayRead::stopsByItem($stations['courses'], $passId);
        $cooks = $this->trayRead->cooksByStop($event);
        $nameOf = $this->rosterNames->of($event);
        $rows = Dict\from_entries(Vec\map($this->serviceItemRepository->findOfCourse($course), static fn (ServiceItem $item): array => [$item->getItemKey(), $item]));
        $states = Dict\map($rows, static fn (ServiceItem $item): ItemState => $item->getState());
        $plates = $this->servicePlateRepository->findOnEvent($event);
        $byGuest = Dict\group_by(
            Vec\filter($plates, static fn (ServicePlate $plate): bool => $plate->getCourse()->getId()->toRfc4122() === $courseId),
            static fn (ServicePlate $plate): string => $plate->getGuest()->getId()->toRfc4122(),
        );
        $fired = Vec\map($this->serviceFiringRepository->findOfCourse($course), static fn (ServiceFiring $one): string => $one->getTableKey());

        $runOutItems = $this->serviceItemRepository->findRunOutOn($event);
        $waitingOn = Dict\from_entries(Vec\map($runOutItems, static fn (ServiceItem $item): array => [$item->getId()->toRfc4122(), RunOuts::waitingOn($item, $plates)]));
        $choosing = Dict\flip(Vec\unique(Vec\flat_map(
            Vec\filter($runOutItems, static fn (ServiceItem $item): bool => $item->getCourse()->getId()->toRfc4122() === $courseId),
            static fn (ServiceItem $item): array => Vec\map(Vec\keys($waitingOn[$item->getId()->toRfc4122()]), static fn (int|string $id): string => (string) $id),
        )));
        $statuses = [];
        $holding = [];
        $notHere = 0;

        foreach ($tables as $table) {
            foreach ($table->guests as $at) {
                $id = $at['guest']->getId()->toRfc4122();
                $theirs = $byGuest[$id] ?? [];

                if (!$at['guest']->hasArrived()) {
                    $notHere += Iter\contains($fired, $table->key) ? 1 : 0;
                } elseif (Iter\any($theirs, static fn (ServicePlate $plate): bool => $plate->isOrder())) {
                    $held = self::holdingOn($theirs, $states);
                    $statuses[$id] = match (true) {
                        isset($choosing[$id]) => 'choice',
                        [] !== $held => 'kitchen',
                        default => self::statusOf($theirs),
                    };

                    foreach ($held as $key) {
                        $holding[$key][$id] = true;
                    }
                }
            }
        }

        $counts = ['due' => Iter\count($statuses), 'served' => 0, 'onTray' => 0, 'kitchen' => 0, 'choice' => 0, 'toServe' => 0, 'notHere' => $notHere];

        foreach ($statuses as $status) {
            ++$counts[$status];
        }

        $plan = $this->seatingPlanRepository->findOneForEvent($event);
        $sections = [];
        $toServeSince = [];

        foreach (null === $plan ? [] : $this->seatingSectionRepository->findInPlan($plan) as $section) {
            $sections[$section->getId()->toRfc4122()] = ['section' => $section, 'people' => $this->serviceTables->onSection($section), 'due' => 0, 'served' => 0, 'toServe' => 0, 'onTray' => 0];
        }

        foreach ($tables as $table) {
            if (null === $table->section) {
                continue;
            }

            $sectionId = $table->section->getId()->toRfc4122();

            foreach ($table->guests as $at) {
                $id = $at['guest']->getId()->toRfc4122();
                $status = $statuses[$id] ?? null;
                $sections[$sectionId]['due'] += null === $status ? 0 : 1;

                $sections[$sectionId]['served'] += 'served' === $status ? 1 : 0;
                $sections[$sectionId]['toServe'] += 'toServe' === $status ? 1 : 0;
                $sections[$sectionId]['onTray'] += 'onTray' === $status ? 1 : 0;

                if ('toServe' === $status) {
                    foreach ($byGuest[$id] ?? [] as $plate) {
                        $made = RoomWaits::madeAt($plate);
                        $toServeSince[$sectionId] = isset($toServeSince[$sectionId]) && $toServeSince[$sectionId] < $made ? $toServeSince[$sectionId] : $made;
                    }
                }
            }
        }

        $alerts = [];

        foreach ($sections as $sectionId => $one) {
            if ([] === $one['people'] && isset($toServeSince[$sectionId])) {
                $alerts[] = ['kind' => 'nobody', 'id' => 'nobody:' . $sectionId, 'section' => ['id' => $sectionId, 'name' => $one['section']->getName()], 'since' => $toServeSince[$sectionId]];
            }
        }

        $entry = Iter\search($stations['courses'], static fn (array $one): bool => $one['course']->getId()->equals($course->getId()));
        $walk = Dict\flip(Vec\map($stations['stops'], static fn (array $stop): string => $stop['id']));
        $stops = Dict\from_entries(Vec\map($stations['stops'], static fn (array $stop): array => [$stop['id'], $stop]));
        $inMenuOrder = Vec\map_with_key($entry['items'] ?? [], static fn (int $i, array $item): array => ['key' => $item['key'], 'name' => $item['name'], 'stop' => $item['stop'], 'menu' => $i, 'row' => $rows[$item['key']] ?? null, 'course' => null]);
        $earlierItems = Vec\filter_nulls(Vec\map(
            Vec\filter($runOutItems, static fn (ServiceItem $item): bool => $item->getCourse()->getPosition() < $course->getPosition() && [] !== $waitingOn[$item->getId()->toRfc4122()]),
            static function (ServiceItem $item) use ($stations): ?array {
                $entry = Iter\search($stations['courses'], static fn (array $one): bool => $one['course']->getId()->equals($item->getCourse()->getId()));
                $found = Iter\search($entry['items'] ?? [], static fn (array $one): bool => $one['key'] === $item->getItemKey());

                return null === $found ? null : ['key' => $found['key'], 'name' => $found['name'], 'stop' => $found['stop'], 'menu' => $item->getCourse()->getPosition(), 'row' => $item, 'course' => ['id' => $item->getCourse()->getId()->toRfc4122(), 'name' => $item->getCourse()->getName()]];
            },
        ));
        $kitchen = [];

        foreach (Vec\sort_by([...$inMenuOrder, ...$earlierItems], static fn (array $item): array => [$item['stop'] === $passId, $walk[$item['stop']] ?? 0, null === $item['course'] ? 0 : 1, $item['menu']]) as $item) {
            $row = $item['row'];
            $preparing = ItemState::Preparing === $row?->getState();
            $since = $preparing ? $row?->getPreparingSince() ?? $row?->getChangedAt() : null;
            $readyIn = $preparing ? $row?->getReadyIn() : null;
            $readyBy = null === $readyIn ? null : $row?->getChangedAt()?->modify('+' . $readyIn . ' minutes');
            $heldUpAt = null === $since ? null : $readyBy ?? $since->modify('+' . self::HELD_UP_MINUTES . ' minutes');
            $runOut = $row?->runOut();
            $waiting = null === $runOut ? Iter\count($holding[$item['key']] ?? []) : Iter\count($waitingOn[$row->getId()->toRfc4122()] ?? []);
            $stop = $item['stop'] === $passId ? null : $stops[$item['stop']] ?? null;
            $station = null === $stop ? null : ['id' => $stop['id'], 'name' => $stop['name']];
            $heldUp = $waiting > 0 && null !== $since && null !== $heldUpAt && $heldUpAt <= $now;
            $kitchen[] = [
                'key' => $item['key'],
                'name' => $item['name'],
                'stop' => $station,
                'people' => null === $stop ? [] : $cooks[$stop['id']] ?? [],
                'state' => $row?->getState() ?? ItemState::Ready,
                'readyIn' => null !== $readyBy && $readyBy > $now ? (int) Math\ceil(($readyBy->getTimestamp() - $now->getTimestamp()) / 60) : null,
                'waiting' => $waiting,
                'heldUpMinutes' => $heldUp ? (int) Math\floor(($now->getTimestamp() - $since->getTimestamp()) / 60) : null,
                'course' => $item['course'],
                'runOut' => null === $runOut ? null : ['at' => $runOut['at'], 'by' => $this->named($runOut['by'], $nameOf)],
            ];

            if ($heldUp) {
                $alerts[] = ['kind' => 'heldUp', 'id' => 'heldUp:' . $courseId . ':' . $item['key'], 'item' => ['key' => $item['key'], 'name' => $item['name']], 'station' => $station, 'minutes' => $kitchen[Iter\count($kitchen) - 1]['heldUpMinutes'], 'since' => $heldUpAt];
            }
        }

        foreach ($runOutItems as $item) {
            $waiting = Iter\count($waitingOn[$item->getId()->toRfc4122()]);
            $raisedAt = $item->getRaisedAt();

            if ($waiting > 0 && null !== $raisedAt) {
                $entry = Iter\search($stations['courses'], static fn (array $one): bool => $one['course']->getId()->equals($item->getCourse()->getId()));
                $found = Iter\search($entry['items'] ?? [], static fn (array $one): bool => $one['key'] === $item->getItemKey());
                $stop = null === $found ? null : $stops[$found['stop']] ?? null;
                $alerts[] = [
                    'kind' => 'runOut',
                    'id' => 'runOut:' . $item->getId()->toRfc4122() . ':' . $raisedAt->format('Uv'),
                    'item' => ['key' => $item->getItemKey(), 'name' => $found['name'] ?? null],
                    'course' => ['id' => $item->getCourse()->getId()->toRfc4122(), 'name' => $item->getCourse()->getName()],
                    'station' => null === $stop ? null : ['id' => $stop['id'], 'name' => $stop['name']],
                    'waiting' => $waiting,
                    'asking' => $this->runOuts->asking($item, $waitingOn[$item->getId()->toRfc4122()]),
                    'since' => $raisedAt,
                ];
            }
        }

        $due = Vec\filter(Vec\flat_map($tables, static fn (ServingTable $table): array => Vec\map($table->guests, static fn (array $at): Guest => $at['guest'])), static fn (Guest $guest): bool => isset($statuses[$guest->getId()->toRfc4122()]));
        $needs = [] === $due ? [] : $this->guestNeedsRecord->of($due);

        foreach ($tables as $table) {
            $here = Vec\filter(Vec\map($table->guests, static fn (array $at): Guest => $at['guest']), static fn (Guest $guest): bool => isset($statuses[$guest->getId()->toRfc4122()]));

            foreach ($here as $guest) {
                $id = $guest->getId()->toRfc4122();
                $flags = $needs[$id] ?? GuestNeeds::none();
                $others = Vec\filter($here, static fn (Guest $other): bool => !$other->getId()->equals($guest->getId()));
                $leftBehind = ServiceRules::isFlagged($flags)
                    && !Iter\contains(['served', 'kitchen', 'choice'], $statuses[$id] ?? null)
                    && [] !== $others
                    && Iter\all($others, static fn (Guest $other): bool => 'served' === ($statuses[$other->getId()->toRfc4122()] ?? null));

                if ($leftBehind) {
                    $servedAt = Vec\map(
                        Vec\flat_map($others, static fn (Guest $other): array => $byGuest[$other->getId()->toRfc4122()] ?? []),
                        static fn (ServicePlate $plate): DateTimeImmutable => new DateTimeImmutable($plate->getSteps()[Iter\count($plate->getSteps()) - 1]['at']),
                    );
                    $alerts[] = ['kind' => 'leftBehind', 'id' => 'leftBehind:' . $id, 'table' => $table->key, 'guest' => ['id' => $id, 'name' => $guest->getFullName(), 'flags' => ServiceRules::flags($flags)], 'since' => Iter\last(Vec\sort($servedAt)) ?? $now];
                }
            }
        }

        $unstaffedSince = [];

        foreach ($plates as $plate) {
            if (!Iter\contains([PlateStage::ToServe, PlateStage::Dishing], $plate->getStage())) {
                continue;
            }

            foreach ($plate->getItems() as $item) {
                $stop = $stopOf[$plate->getCourse()->getId()->toRfc4122() . '|' . $item['key']] ?? $passId;
                $made = RoomWaits::madeAt($plate);

                if ($stop !== $passId && [] === ($cooks[$stop] ?? [])) {
                    $unstaffedSince[$stop] = isset($unstaffedSince[$stop]) && $unstaffedSince[$stop] < $made ? $unstaffedSince[$stop] : $made;
                }
            }
        }

        foreach ($unstaffedSince as $stop => $since) {
            $alerts[] = ['kind' => 'stationNobody', 'id' => 'station:' . $stop, 'station' => ['id' => $stop, 'name' => $stops[$stop]['name'] ?? ''], 'since' => $since];
        }

        $open = Vec\filter($plates, static fn (ServicePlate $plate): bool => null !== $plate->getTray() && PlateStage::Served !== $plate->getStage());
        $trays = $this->serviceTrayRepository->findIn(Vec\unique(Vec\filter_nulls(Vec\map($open, static fn (ServicePlate $plate): ?string => $plate->getTray()?->getId()->toRfc4122()))));

        foreach ($trays as $tray) {
            $pause = $tray->pausedSince();

            if (null !== $pause) {
                $alerts[] = [
                    'kind' => 'paused',
                    'id' => 'paused:' . $tray->getId()->toRfc4122(),
                    'table' => $tray->getTableKey(),
                    'tray' => $tray->getId()->toRfc4122(),
                    'waiter' => TrayRead::waiter($tray, $nameOf),
                    'pausedBy' => $this->trayRead->stepBy($tray, $pause, $nameOf),
                    'since' => new DateTimeImmutable($pause['at']),
                ];
            }
        }

        return [
            'course' => $course,
            'counts' => $counts,
            'sections' => Vec\values($sections),
            'kitchen' => $kitchen,
            'trays' => $trays,
            'plates' => $plates,
            'alerts' => $alerts,
            'accountOf' => $this->rosterNames->accountOf($event),
            'nameOf' => $nameOf,
        ];
    }

    /**
     * @param Closure(?User): string $nameOf
     *
     * @return ?array{id: string, name: string}
     */
    private function named(?string $userId, Closure $nameOf): ?array
    {
        $user = null === $userId ? null : $this->userRepository->find(Uuid::fromString($userId));

        return TrayRead::kept($userId, $user, $nameOf);
    }

    /**
     * @param list<ServicePlate>       $theirs a guest's plates of the course
     * @param array<string, ItemState> $states
     *
     * @return list<string> the items they are held on in the kitchen: their order's, held as sc-4005 has it, and a To follow plate's still Preparing
     */
    public static function holdingOn(array $theirs, array $states): array
    {
        $keys = [];

        foreach ($theirs as $plate) {
            if (PlateStage::ToServe === $plate->getStage() && null === $plate->getTray() && (ServiceRules::isHeld($plate, $states) || OwedReason::ToFollow === $plate->getOwedReason())) {
                $keys = [...$keys, ...ServiceRules::preparing($plate, $states)];
            }
        }

        return Vec\unique($keys);
    }

    /**
     * @param list<ServicePlate> $theirs a guest's plates of the course, their order among them
     *
     * @return 'toServe'|'onTray'|'served'
     */
    public static function statusOf(array $theirs): string
    {
        $open = Vec\filter($theirs, static fn (ServicePlate $plate): bool => PlateStage::Served !== $plate->getStage());

        if (Iter\any($open, static fn (ServicePlate $plate): bool => PlateStage::ToServe === $plate->getStage())) {
            return 'toServe';
        }

        return [] === $open ? 'served' : 'onTray';
    }
}
