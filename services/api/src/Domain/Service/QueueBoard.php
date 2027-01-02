<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Service\Model\ServingTable;
use App\Domain\Staff\RosterNames;
use App\Domain\Staff\Station\ServiceTables;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MenuCourse;
use App\Entity\SeatingSection;
use App\Entity\ServicePlate;
use App\Entity\ServiceTray;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\ItemState;
use App\Enum\PlateStage;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingSectionRepository;
use App\Repository\ServicePlateRepository;
use App\Repository\ServiceQueueRepository;
use App\Repository\ServiceRunRepository;
use Closure;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** Queue on Service (sc-36033): each section's queue as the floor lead sees it, every place with what Next and its tags are read from, and who is on the section. */
final readonly class QueueBoard
{
    public function __construct(
        private QueueOrders $queueOrders,
        private ServiceRead $serviceRead,
        private ServiceTables $serviceTables,
        private RosterNames $rosterNames,
        private SeatingPlanRepository $seatingPlanRepository,
        private SeatingSectionRepository $seatingSectionRepository,
        private ServicePlateRepository $servicePlateRepository,
        private ServiceQueueRepository $serviceQueueRepository,
        private ServiceRunRepository $serviceRunRepository,
        private GuestNeedsRecord $guestNeedsRecord,
        private ClockInterface $clock,
    ) {
    }

    /** @return array{phase: string, sections: list<array<string, mixed>>} */
    public function of(Event $event): array
    {
        $run = $this->serviceRunRepository->findOneOf($event);
        $phase = ServicePhases::ofRun($event, $run, $this->clock->now());
        $plan = $this->seatingPlanRepository->findOneForEvent($event);

        if (null === $plan) {
            return ['phase' => $phase->value, 'sections' => []];
        }

        $orders = $this->queueOrders->orders($event);
        $kept = $this->serviceQueueRepository->findOnEvent($event);
        $plates = $this->servicePlateRepository->findOnEvent($event);
        $atTable = Dict\group_by($plates, static fn (ServicePlate $plate): string => $plate->getTableKey());
        $states = [];
        $stateOf = function (ServicePlate $plate) use (&$states): array {
            $course = $plate->getCourse();

            return $states[$course->getId()->toRfc4122()] ??= $this->serviceRead->states($course);
        };
        $nameOf = $this->rosterNames->of($event);
        $accountOf = $this->rosterNames->accountOf($event);
        $carrying = self::carrying($plates, $stateOf);
        $tables = Vec\flat_map(Vec\values($orders), static fn (array $theirs): array => $theirs);
        $guests = Vec\flat_map($tables, static fn (ServingTable $table): array => Vec\map($table->guests, static fn (array $at): Guest => $at['guest']));
        $needs = [] === $guests ? [] : $this->guestNeedsRecord->of($guests);
        $course = $run?->getCourse();
        $place = static fn (ServingTable $table): array => self::place($table, $atTable[$table->key] ?? [], $course, $stateOf, $nameOf, $needs);

        return [
            'phase' => $phase->value,
            'sections' => Vec\map($this->seatingSectionRepository->findInPlan($plan), function (SeatingSection $section) use ($orders, $kept, $place, $atTable, $accountOf, $carrying): array {
                $id = $section->getId()->toRfc4122();
                $queue = $kept[$id] ?? null;

                return [
                    'id' => $id,
                    'name' => $section->getName(),
                    'version' => $queue?->getVersion() ?? 0,
                    'ordered' => Iter\any($orders[$id] ?? [], static fn (ServingTable $table): bool => Iter\any($atTable[$table->key] ?? [], static fn (ServicePlate $plate): bool => $plate->isOrder())),
                    'places' => Vec\map($orders[$id] ?? [], $place),
                    'people' => Vec\map($this->serviceTables->onSection($section), static function (StaffMember $person) use ($accountOf, $carrying): array {
                        $account = $accountOf($person);

                        return [
                            'id' => $person->getId()->toRfc4122(),
                            'name' => $person->getFullName(),
                            'user' => $account?->getId()->toRfc4122(),
                            'tray' => null === $account ? null : $carrying[$account->getId()->toRfc4122()] ?? null,
                        ];
                    }),
                ];
            }),
        ];
    }

    /**
     * @param list<ServicePlate>                              $plates  at the place
     * @param Closure(ServicePlate): array<string, ItemState> $stateOf
     * @param Closure(?User): string                          $nameOf
     * @param array<string, GuestNeeds>                       $needs   by guest id
     */
    private static function place(ServingTable $table, array $plates, ?MenuCourse $course, Closure $stateOf, Closure $nameOf, array $needs): array
    {
        $orders = Vec\filter($plates, static fn (ServicePlate $plate): bool => $plate->isOrder());
        $theCourse = null === $course ? [] : Vec\filter($plates, static fn (ServicePlate $plate): bool => $plate->getCourse()->getId()->equals($course->getId()));
        $ofCourse = Vec\filter($theCourse, static fn (ServicePlate $plate): bool => $plate->isOrder());
        $counts = ServiceCounts::of($ofCourse, [] === $ofCourse ? [] : $stateOf($ofCourse[0]));
        $choosing = Dict\from_keys(
            Vec\map(Vec\filter($theCourse, static fn (ServicePlate $plate): bool => [] !== ServiceRules::runOut($plate, $stateOf($plate))), self::guestOf(...)),
            static fn (): bool => true,
        );
        $notChoosing = static fn (ServicePlate $plate): bool => !Iter\contains_key($choosing, self::guestOf($plate));
        $waiting = Vec\filter($plates, static fn (ServicePlate $plate): bool => ServiceRules::isWaiting($plate, $stateOf($plate)));
        $toServe = Dict\from_keys(Vec\map($waiting, static fn (ServicePlate $plate): string => $plate->getGuest()->getId()->toRfc4122()), static fn (): bool => true);
        $owed = Vec\filter($waiting, static fn (ServicePlate $plate): bool => $plate->isOwed());
        $owedSince = Vec\sort(Vec\filter_nulls(Vec\map($owed, static fn (ServicePlate $plate): ?string => $plate->getOwedAt()?->format(\DATE_RFC3339_EXTENDED))));
        $onTrays = Dict\unique(Vec\filter_nulls(Vec\map(
            Vec\filter($plates, static fn (ServicePlate $plate): bool => null !== $plate->getTray() && PlateStage::Served !== $plate->getStage()),
            static fn (ServicePlate $plate): ?ServiceTray => $plate->getTray(),
        )));

        return [
            'key' => $table->key,
            'kind' => $table->kind,
            'name' => $table->name,
            'seats' => $table->seats,
            'seated' => Iter\count($table->guests),
            'offered' => Iter\any($waiting, static fn (ServicePlate $plate): bool => !$plate->isOwed()),
            'toServe' => Iter\count(Vec\filter($waiting, static fn (ServicePlate $plate): bool => !$plate->isOwed() && $notChoosing($plate))),
            'owedSince' => $owedSince[0] ?? null,
            'owed' => Iter\count($owed),
            'served' => [] !== $orders && Iter\all($orders, static fn (ServicePlate $plate): bool => PlateStage::Served === $plate->getStage()),
            'trays' => Vec\values(Dict\unique_by(Vec\filter_nulls(Vec\map(Vec\values($onTrays), static fn (ServiceTray $tray): ?array => TrayRead::waiter($tray, $nameOf))), static fn (array $waiter): string => $waiter['id'])),
            'course' => [
                'due' => Iter\count($ofCourse),
                'served' => $counts['stages'][PlateStage::Served->value] ?? 0,
                'choice' => Iter\count($choosing),
                'onTray' => Iter\count(Vec\filter($ofCourse, static fn (ServicePlate $plate): bool => null !== $plate->getTray() && PlateStage::Served !== $plate->getStage() && $notChoosing($plate))),
                'kitchen' => Iter\count(Vec\filter($ofCourse, static fn (ServicePlate $plate): bool => ServiceRules::isHeld($plate, $stateOf($plate)) && $notChoosing($plate))),
            ],
            'flags' => Vec\filter(
                Vec\map(
                    Vec\filter($table->guests, static fn (array $at): bool => Iter\contains_key($toServe, $at['guest']->getId()->toRfc4122())),
                    static fn (array $at): array => ServiceRules::flags($needs[$at['guest']->getId()->toRfc4122()] ?? GuestNeeds::none()),
                ),
                static fn (array $flags): bool => [] !== $flags['allergens'] || [] !== $flags['diet'] || null !== $flags['allergenOther'] || null !== $flags['dietOther'],
            ),
        ];
    }

    /**
     * @param list<ServicePlate>                              $plates
     * @param Closure(ServicePlate): array<string, ItemState> $stateOf
     */
    private static function carrying(array $plates, Closure $stateOf): array
    {
        $carrying = [];

        foreach ($plates as $plate) {
            $tray = $plate->getTray();

            if (null === $tray || PlateStage::Served === $plate->getStage()) {
                continue;
            }

            $id = $tray->getWaiter()?->getId()->toRfc4122();

            if (null === $id) {
                continue;
            }

            $carrying[$id] ??= ['table' => $tray->getTableKey(), 'plates' => Iter\count(Vec\filter($plates, static fn (ServicePlate $one): bool => $one->getTray() === $tray && self::isCarried($one, $stateOf($one))))];
        }

        return $carrying;
    }

    /**
     * @param array<string, ItemState> $states
     */
    private static function isCarried(ServicePlate $plate, array $states): bool
    {
        return Iter\all(ServiceRules::runOut($plate, $states), static fn (string $key): bool => Iter\contains($plate->getToFollow(), $key));
    }

    private static function guestOf(ServicePlate $plate): string
    {
        return $plate->getGuest()->getId()->toRfc4122();
    }
}
