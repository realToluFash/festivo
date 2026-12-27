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
use App\Entity\ServiceFiring;
use App\Entity\ServiceItem;
use App\Entity\ServicePlate;
use App\Entity\ServiceTray;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\ItemState;
use App\Enum\NoOrderReason;
use App\Enum\PlateStage;
use App\Http\Access\Grants;
use App\Repository\ServiceFiringRepository;
use App\Repository\ServiceItemRepository;
use App\Repository\ServicePlateRepository;
use Closure;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** @phpstan-type Viewer array{grants: Grants, user: User} */
final readonly class ServiceRead
{
    public function __construct(
        private ServingTables $servingTables,
        private ServingStationsInterface $servingStations,
        private ServiceTables $serviceTables,
        private RosterNames $rosterNames,
        private GuestNeedsRecord $guestNeedsRecord,
        private ServiceFiringRepository $serviceFiringRepository,
        private ServiceItemRepository $serviceItemRepository,
        private ServicePlateRepository $servicePlateRepository,
        private TrayRead $trayRead,
        private ServicePhases $servicePhases,
        private ClockInterface $clock,
        private RunOuts $runOuts,
    ) {
    }

    /** @param ?Viewer $viewer */
    public function of(MenuCourse $course, ?array $viewer): array
    {
        $event = $course->getEvent();
        $stations = $this->servingStations->of($event);
        $stops = Dict\from_entries(Vec\map($stations['stops'], static fn (array $stop): array => [$stop['id'], $stop]));
        $passId = $stations['stops'][0]['id'];
        $stopOf = TrayRead::stopsByItem($stations['courses'], $passId);
        $states = $this->states($course);
        $plates = $this->servicePlateRepository->findOfCourse($course);
        $trays = $this->trayRead->trays($plates);
        $cooks = [] === $trays ? [] : $this->trayRead->cooksByStop($event);
        $nameOf = $this->rosterNames->of($event);
        $onTrays = $this->servicePlateRepository->findOnTrays($trays);
        $firings = Dict\from_entries(Vec\map($this->serviceFiringRepository->findOfCourse($course), static fn (ServiceFiring $one): array => [$one->getTableKey(), $one]));
        $tables = $this->servingTables->of($event);
        $guests = Vec\flat_map($tables, static fn (ServingTable $table): array => Vec\map($table->guests, static fn (array $at): Guest => $at['guest']));
        $needs = [] === $guests ? [] : $this->guestNeedsRecord->of($guests);
        $ordersByGuest = Dict\from_entries(Vec\map(Vec\filter($plates, static fn (ServicePlate $plate): bool => $plate->isOrder()), static fn (ServicePlate $plate): array => [$plate->getGuest()->getId()->toRfc4122(), $plate]));
        $owedByGuest = Dict\group_by(Vec\filter($plates, static fn (ServicePlate $plate): bool => !$plate->isOrder()), static fn (ServicePlate $plate): string => $plate->getGuest()->getId()->toRfc4122());
        $carriedBy = [];

        foreach ($onTrays as $plate) {
            $carriedBy[$plate->getGuest()->getId()->toRfc4122()][] = $plate->getTray()?->getWaiter()?->getId()->toRfc4122();
        }

        $isYou = null === $viewer ? static fn (StaffMember $one): bool => false : $this->rosterNames->isTheirs($event, $viewer['user']);

        $replacements = $this->runOuts->replacementsOf($course);

        $tableReads = Vec\map($tables, function (ServingTable $table) use ($course, $viewer, $states, $firings, $needs, $ordersByGuest, $owedByGuest, $carriedBy, $isYou, $replacements): array {
            $namesHere = null !== $viewer && $this->serviceTables->mayWriteAt($viewer['grants'], $viewer['user'], $table->section);
            $firing = $firings[$table->key] ?? null;
            $theirs = Vec\filter_nulls(Vec\map($table->guests, static fn (array $at): ?ServicePlate => $ordersByGuest[$at['guest']->getId()->toRfc4122()] ?? null));

            return [
                ...$this->place($table, $isYou),
                'firedAt' => $firing?->getFiredAt()->format(\DATE_RFC3339_EXTENDED),
                'guests' => Vec\map($table->guests, function (array $at) use ($viewer, $namesHere, $states, $firing, $needs, $ordersByGuest, $owedByGuest, $carriedBy, $replacements): array {
                    $guest = $at['guest'];
                    $id = $guest->getId()->toRfc4122();
                    $order = $ordersByGuest[$id] ?? null;
                    $named = $namesHere || (null !== $viewer && Iter\contains($carriedBy[$id] ?? [], $viewer['user']->getId()->toRfc4122()));

                    return [
                        ...self::seat($at, $named, $needs),
                        'order' => null === $order ? null : $this->order($order, $states, $owedByGuest[$id] ?? [], $replacements[$id] ?? []),
                        'noOrder' => null !== $order ? null : self::noOrder($guest, $firing)?->value,
                    ];
                }),
                'plates' => $this->queue($course, $table, $states),
                'counts' => ServiceCounts::of($theirs, $states),
                'waitingSince' => ServiceCounts::waitingSince($theirs),
            ];
        });

        return [
            'course' => ['id' => $course->getId()->toRfc4122(), 'name' => $course->getName()],
            'items' => $this->items($course, $stations['courses'], $stops, $passId, $states, $plates),
            'tables' => $tableReads,
            'trays' => Vec\map($trays, fn (ServiceTray $tray): array => $this->trayRead->tray($tray, $onTrays, $stations['stops'], $stopOf, $cooks, $passId, $nameOf)),
            'sections' => ServiceCounts::bySection($tableReads),
            'counts' => ServiceCounts::of(Vec\filter($plates, static fn (ServicePlate $plate): bool => $plate->isOrder()), $states),
            // Not in a patch: it moves with the clock and the event, and a device learns it from the heartbeat and its reads (sc-4028).
            ...(null === $viewer ? [] : ['phase' => $this->servicePhases->of($event, $this->clock->now())->value]),
        ];
    }

    /**
     * The seating plan's tables as a course's read has them, with no course: an event whose menu has no course yet still has its room (sc-4026).
     *
     * @param Viewer $viewer
     */
    public function seated(Event $event, array $viewer): array
    {
        $tables = $this->servingTables->of($event);
        $guests = Vec\flat_map($tables, static fn (ServingTable $table): array => Vec\map($table->guests, static fn (array $at): Guest => $at['guest']));
        $needs = [] === $guests ? [] : $this->guestNeedsRecord->of($guests);
        $isYou = $this->rosterNames->isTheirs($event, $viewer['user']);

        return Vec\map($tables, function (ServingTable $table) use ($viewer, $needs, $isYou): array {
            $named = $this->serviceTables->mayWriteAt($viewer['grants'], $viewer['user'], $table->section);

            return [
                ...$this->place($table, $isYou),
                'firedAt' => null,
                'guests' => Vec\map($table->guests, static fn (array $at): array => [...self::seat($at, $named, $needs), 'order' => null, 'noOrder' => self::noOrder($at['guest'], null)?->value]),
                'plates' => [],
            ];
        });
    }

    /** @param Closure(StaffMember): bool $isYou */
    private function place(ServingTable $table, Closure $isYou): array
    {
        return [
            'key' => $table->key,
            'kind' => $table->kind,
            'name' => $table->name,
            'seats' => $table->seats,
            'section' => null === $table->section ? null : ['id' => $table->section->getId()->toRfc4122(), 'name' => $table->section->getName()],
            'people' => Vec\map($this->serviceTables->onSection($table->section), static fn (StaffMember $one): array => ['id' => $one->getId()->toRfc4122(), 'name' => $one->getFullName(), 'you' => $isYou($one)]),
        ];
    }

    /**
     * @param array{guest: Guest, seat: string} $at
     * @param array<string, GuestNeeds>         $needs
     */
    private static function seat(array $at, bool $named, array $needs): array
    {
        $id = $at['guest']->getId()->toRfc4122();

        return [
            'id' => $id,
            'seat' => $at['seat'],
            'name' => $named ? $at['guest']->getFullName() : null,
            'flags' => ServiceRules::flags($needs[$id] ?? GuestNeeds::none()),
        ];
    }

    /** @return array<string, ItemState> the course's items by key; one not there is Ready */
    public function states(MenuCourse $course): array
    {
        return Dict\from_entries(Vec\map($this->serviceItemRepository->findOfCourse($course), static fn (ServiceItem $item): array => [$item->getItemKey(), $item->getState()]));
    }

    /**
     * @param list<array{course: MenuCourse, items: list<array{name: string, key: string, stop: string}>}> $courses
     * @param array<string, array{id: string, name: string}>                                               $stops
     * @param array<string, ItemState>                                                                     $states
     * @param list<ServicePlate>                                                                           $plates
     */
    private function items(MenuCourse $course, array $courses, array $stops, string $passId, array $states, array $plates): array
    {
        $entry = Iter\search($courses, static fn (array $one): bool => $one['course']->getId()->equals($course->getId()));
        $items = Vec\map($entry['items'] ?? [], static fn (array $item): array => ['key' => $item['key'], 'name' => $item['name'], 'stop' => $item['stop']]);

        if (Iter\any($plates, static fn (ServicePlate $plate): bool => Iter\any($plate->getItems(), static fn (array $item): bool => OrderMaker::CHEFS_CHOICE === $item['key']))) {
            $items[] = ['key' => OrderMaker::CHEFS_CHOICE, 'name' => null, 'stop' => $passId];
        }

        $rows = Dict\from_entries(Vec\map($this->serviceItemRepository->findOfCourse($course), static fn (ServiceItem $item): array => [$item->getItemKey(), $item]));

        $runOut = Vec\flat_map($plates, static fn (ServicePlate $plate): array => ServiceRules::runOut($plate, $states));

        return Vec\map($items, function (array $item) use ($stops, $states, $rows, $runOut, $plates): array {
            $row = $rows[$item['key']] ?? null;
            $standing = $row?->getStanding();

            return [
                'id' => $row?->getId()->toRfc4122(),
                'key' => $item['key'],
                'name' => $item['name'],
                'station' => $stops[$item['stop']] ?? null,
                'state' => ($states[$item['key']] ?? ItemState::Ready)->value,
                'readyIn' => $row?->getReadyIn(),
                'changedAt' => $row?->getChangedAt()?->format(\DATE_RFC3339_EXTENDED),
                'changedBy' => $row?->getChangedBy()?->getId()->toRfc4122(),
                'preparingSince' => $row?->getPreparingSince()?->format(\DATE_RFC3339_EXTENDED),
                'runOut' => $row?->runOut(),
                'standing' => $standing,
                'waiting' => Iter\count(Vec\filter($runOut, static fn (string $key): bool => $key === $item['key'])),
                'runOuts' => $row?->getRunOuts() ?? [],
                'asks' => null === $row ? [] : $this->runOuts->asksRead($row),
                'asking' => null === $row ? null : $this->runOuts->asking($row, RunOuts::waitingOn($row, $plates)),
            ];
        });
    }

    /**
     * @param array<string, ItemState>   $states
     * @param list<ServicePlate>         $owed
     * @param list<array<string, mixed>> $replacements
     */
    private function order(ServicePlate $order, array $states, array $owed, array $replacements): array
    {
        $held = ServiceRules::isHeld($order, $states);
        $holding = ServiceRules::holding($order, $states);

        return [
            ...$this->plate($order, $states),
            'held' => $held,
            'holding' => $held ? $holding : [],
            'choice' => $order->getChoice()?->value,
            'owed' => Vec\map($owed, fn (ServicePlate $plate): array => $this->plate($plate, $states)),
            'waitingForChoice' => Vec\unique(Vec\flat_map([$order, ...$owed], static fn (ServicePlate $plate): array => ServiceRules::runOut($plate, $states))),
            'replacements' => $replacements,
        ];
    }

    /** @param array<string, ItemState> $states */
    private function plate(ServicePlate $plate, array $states): array
    {
        return [
            'id' => $plate->getId()->toRfc4122(),
            'guestId' => $plate->getGuest()->getId()->toRfc4122(),
            'courseId' => $plate->getCourse()->getId()->toRfc4122(),
            'isOrder' => $plate->isOrder(),
            'stage' => $plate->getStage()->value,
            'items' => Vec\map($plate->getItems(), static fn (array $item): array => [...$item, 'state' => ($states[$item['key']] ?? ItemState::Ready)->value]),
            'variant' => $plate->getVariant(),
            'toFollow' => $plate->getToFollow(),
            'trayId' => $plate->getTray()?->getId()->toRfc4122(),
            'steps' => $plate->getSteps(),
            'owedReason' => $plate->getOwedReason()?->value,
            'owedAt' => $plate->getOwedAt()?->format(\DATE_RFC3339_EXTENDED),
            'sentBack' => Vec\map($plate->getSentBack(), static fn (array $one): array => ['reason' => $one['reason'], 'at' => $one['at'], 'by' => $one['by']]),
            'changes' => $plate->getChanges(),
        ];
    }

    /** @param array<string, ItemState> $states */
    private function queue(MenuCourse $course, ServingTable $table, array $states): array
    {
        return Vec\map(
            $this->waiting($course, $table, $states),
            fn (ServicePlate $plate): array => $this->plate($plate, $states),
        );
    }

    /**
     * @param array<string, ItemState> $states
     *
     * @return list<ServicePlate>
     */
    public function waiting(MenuCourse $course, ServingTable $table, array $states): array
    {
        $atTable = $this->servicePlateRepository->findAtTable($course->getEvent(), $table->key);
        $statesOf = [$course->getId()->toRfc4122() => $states];
        $stateFor = function (ServicePlate $plate) use (&$statesOf): array {
            $id = $plate->getCourse()->getId()->toRfc4122();

            return $statesOf[$id] ??= $this->states($plate->getCourse());
        };
        $owed = Vec\sort_by(
            Vec\filter($atTable, static fn (ServicePlate $plate): bool => $plate->isOwed() && ServiceRules::isWaiting($plate, $stateFor($plate))),
            static fn (ServicePlate $plate): string => ($plate->getOwedAt()?->format('U.u') ?? '') . $plate->getId()->toRfc4122(),
        );
        if (Iter\any($atTable, static fn (ServicePlate $plate): bool => !$plate->isOwed() && PlateStage::ToServe === $plate->getStage() && $plate->getCourse()->getPosition() < $course->getPosition())) {
            return $owed;
        }

        $seatOrder = Dict\flip(Vec\map($table->guests, static fn (array $at): string => $at['guest']->getId()->toRfc4122()));
        $orders = Vec\sort_by(
            Vec\filter($atTable, static fn (ServicePlate $plate): bool => !$plate->isOwed() && $plate->getCourse() === $course && ServiceRules::isWaiting($plate, $states)),
            static fn (ServicePlate $plate): int => $seatOrder[$plate->getGuest()->getId()->toRfc4122()] ?? \PHP_INT_MAX,
        );

        return [...$owed, ...$orders];
    }

    private static function noOrder(Guest $guest, ?ServiceFiring $firing): ?NoOrderReason
    {
        if (!$guest->hasArrived()) {
            return NoOrderReason::NotHereYet;
        }

        return null === $firing ? null : NoOrderReason::NothingForThisCourse;
    }
}
