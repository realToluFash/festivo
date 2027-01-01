<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Guest\GuestNeedsRecord;
use App\Domain\Guest\Interfaces\ArrivalFollowerInterface;
use App\Domain\Guest\Model\GuestNeeds;
use App\Domain\Menu\Interfaces\ServingStationsInterface;
use App\Domain\Service\Model\Expected;
use App\Domain\Service\Model\ServingTable;
use App\Domain\Staff\RosterNames;
use App\Domain\Staff\Station\ServiceTables;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MenuCourse;
use App\Entity\PlatesPerTrip;
use App\Entity\ServiceItem;
use App\Entity\ServicePlate;
use App\Entity\ServiceTray;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\HeldChoice;
use App\Enum\ItemMark;
use App\Enum\ItemState;
use App\Enum\OwedReason;
use App\Enum\Permission;
use App\Enum\PlateStage;
use App\Enum\PlateStep;
use App\Enum\SentBackReason;
use App\Enum\ServicePhase;
use App\Enum\ServicePlace;
use App\Http\Access\Grants;
use App\Http\Exception\ApiException;
use App\Repository\PlatesPerTripRepository;
use App\Repository\ServiceFiringRepository;
use App\Repository\ServiceItemRepository;
use App\Repository\ServicePlateRepository;
use App\Repository\ServiceReplacementRepository;
use App\Repository\ServiceStepRepository;
use Closure;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

final readonly class ServiceSteps implements ArrivalFollowerInterface
{
    /** A Change a plate's step (sc-105404): recorded so no step before it is undone over the new dish, and never undone itself, as the request that made it is closed. */
    public const string PLATE_CHANGE = 'plateChange';

    public function __construct(
        private EntityManagerInterface $entityManager,
        private ServingTables $servingTables,
        private ServiceTables $serviceTables,
        private RosterNames $rosterNames,
        private OrderMaker $orderMaker,
        private ServiceRead $serviceRead,
        private ServiceChanges $serviceChanges,
        private ServingStationsInterface $servingStations,
        private GuestNeedsRecord $guestNeedsRecord,
        private ServiceItemRepository $serviceItemRepository,
        private ServicePlateRepository $servicePlateRepository,
        private ServiceStepRepository $serviceStepRepository,
        private ServiceReplacementRepository $serviceReplacementRepository,
        private TranslatorInterface $translator,
        private ServiceUndo $serviceUndo,
        private ServiceFiringRepository $serviceFiringRepository,
        private ServiceExpectations $serviceExpectations,
        private ServiceWrites $serviceWrites,
        private ServicePhases $servicePhases,
        private PlatesPerTripRepository $platesPerTripRepository,
        private RunOuts $runOuts,
    ) {
    }

    public function fire(MenuCourse $course, ServingTable $table, User $by): void
    {
        $this->write($course->getEvent(), [], function (DateTimeImmutable $now) use ($course, $table, $by): void {
            $this->orderMaker->fire($course, $table, $now, $by);
        });
    }

    /** Before any course is fired, the arrival is stored under a shared lock on the event and nothing else, so arrivals at the door never wait on each other; a firing waits for it, and it for a firing, which then takes the locked path below. */
    public function arrival(Event $event, User $by, Closure $arrival): Guest
    {
        $stored = $this->entityManager->wrapInTransaction(function () use ($event, $arrival): ?Guest {
            $this->entityManager->getConnection()->executeQuery('SELECT 1 FROM events WHERE id = :id FOR SHARE', ['id' => $event->getId()->toRfc4122()]);

            return $this->serviceFiringRepository->anyOn($event) ? null : $arrival();
        });

        return $stored ?? $this->write($event, [], function (DateTimeImmutable $now) use ($event, $arrival, $by): Guest {
            $guest = $arrival();

            if (ServicePhase::On === $this->servicePhases->of($event, $now)) {
                $this->orderMaker->arrived($guest, $now, $by);
            }

            return $guest;
        });
    }

    public function markItem(MenuCourse $course, string $itemKey, ItemState $state, ?int $readyIn, Expected $expected, Grants $grants, User $by): void
    {
        $grants->requireServiceAt(ServicePlace::Pass);

        if (null !== $readyIn && (ItemState::Preparing !== $state || !Iter\contains(ItemState::readyIn(), $readyIn))) {
            throw $this->invalid('readyIn', 'service.ready_in_invalid');
        }

        $this->write($course->getEvent(), [], function (DateTimeImmutable $now) use ($course, $itemKey, $state, $readyIn, $expected, $by): void {
            $this->requireOnCourse($course, $itemKey);
            $item = $this->serviceItemRepository->findOneOf($course, $itemKey);

            if (ItemState::RunOut === $item?->getState()) {
                throw $this->runOuts->alreadyOut($item);
            }

            $this->serviceExpectations->item($expected, $item, $itemKey);

            if (ItemState::RunOut === $state) {
                $this->runOuts->markRunOut($course, $itemKey, $now, $by);

                return;
            }

            $before = null === $item ? ServiceUndo::nothing() : ServiceUndo::before(items: [$item]);
            $made = ServiceUndo::none();

            if (null === $item) {
                $item = new ServiceItem($course, $itemKey);
                $this->entityManager->persist($item);
                $made['items'][] = $item->getId()->toRfc4122();
            }

            $item->mark($state, $readyIn, $now, $by);
            $this->serviceUndo->recorded($course->getEvent(), 'item', $before, $made, $by, $now);
        });
    }

    /** At its station, a station write; on the choice panel, the floor lead's (sc-59384). It has no undo. */
    public function markAvailable(MenuCourse $course, string $itemKey, Grants $grants, User $by): void
    {
        if (!$grants->holds(Permission::ServiceManage)) {
            $grants->requireServiceAt(ServicePlace::Pass);
        }

        $this->write($course->getEvent(), [], function (DateTimeImmutable $now) use ($course, $itemKey, $by): void {
            $this->requireOnCourse($course, $itemKey);
            $this->runOuts->markAvailable($course, $itemKey, $now, $by);
        });
    }

    /**
     * What a guest gets in place of an item run out, chosen by the floor lead (sc-59384): for one guest, or in bulk with no guest.
     *
     * @return int the guests it changed
     */
    public function replace(MenuCourse $course, string $itemKey, ?string $with, ?string $guestId, Grants $grants, User $by): int
    {
        $grants->require(Permission::ServiceManage);

        return $this->write($course->getEvent(), [], function (DateTimeImmutable $now) use ($course, $itemKey, $with, $guestId, $by): int {
            $this->requireOnCourse($course, $itemKey);

            return $this->runOuts->replace($course, $itemKey, $with, $guestId, $now, $by);
        });
    }

    /** Guests asked at their tables what they have instead (sc-59426): one guest, or every guest waiting who isn't asked yet, and the ask stands. */
    public function ask(MenuCourse $course, string $itemKey, ?string $guestId, Grants $grants, User $by): int
    {
        $grants->require(Permission::ServiceManage);

        return $this->write($course->getEvent(), [], function (DateTimeImmutable $now) use ($course, $itemKey, $guestId, $by): int {
            $this->requireOnCourse($course, $itemKey);

            return $this->runOuts->ask($course, $itemKey, $guestId, $now, $by);
        });
    }

    /** A guest's answer at their table, or a change to it: a write at the guest's table (sc-4002). */
    public function answer(MenuCourse $course, string $itemKey, string $guestId, ?string $with, Grants $grants, User $by): void
    {
        $guest = Uuid::isValid($guestId) ? $this->entityManager->find(Guest::class, Uuid::fromString($guestId)) : null;
        $table = null === $guest || !$guest->getEvent()->getId()->equals($course->getEvent()->getId()) ? null : $this->servingTables->ofGuest($course->getEvent(), $guest);
        $this->serviceTables->requireYours($grants, $by, $table?->section);

        if (null === $table) {
            throw $this->invalid('guest', 'service.answer_guest_invalid');
        }

        $this->write($course->getEvent(), [], function (DateTimeImmutable $now) use ($course, $itemKey, $guestId, $with, $by): void {
            $this->requireOnCourse($course, $itemKey);
            $this->runOuts->answer($course, $itemKey, $guestId, $with, $now, $by);
        });
    }

    private function requireOnCourse(MenuCourse $course, string $itemKey): void
    {
        if (!Iter\contains($this->itemKeys($course), $itemKey)) {
            throw $this->invalid('item', 'service.item_not_on_course');
        }
    }

    public function choose(ServicePlate $order, HeldChoice $choice, Expected $expected, Grants $grants, User $by): void
    {
        $this->requireTable($order, $grants, $by);
        $this->write($order->getEvent(), [$order], function (DateTimeImmutable $now) use ($order, $choice, $expected, $by): void {
            $this->serviceExpectations->plates($order->getEvent(), $expected, [$order]);
            $states = $this->serviceRead->states($order->getCourse());

            if (!$order->isOrder() || $order->isOwed() || PlateStage::ToServe !== $order->getStage() || [] === ServiceRules::holding($order, $states) || null !== $order->getTray()) {
                throw self::stageInvalid();
            }

            if (HeldChoice::WhatsReadyNow === $choice && Iter\count(ServiceRules::holding($order, $states)) === Iter\count($order->getItems())) {
                throw new ApiException(ErrorCode::PlateEmpty, 'service.plate_empty');
            }

            $before = ServiceUndo::before(plates: [$order]);
            $order->choose($choice);
            $this->serviceUndo->recorded($order->getEvent(), 'choose', $before, ServiceUndo::none(), $by, $now);
        });
    }

    public function start(MenuCourse $course, string $tableKey, Grants $grants, User $by): ServiceTray
    {
        $table = $this->servingTables->find($course->getEvent(), $tableKey) ?? throw ApiException::notFound('access.not_found');
        $this->serviceTables->requireYours($grants, $by, $table->section);

        return $this->write($course->getEvent(), [], function (DateTimeImmutable $now) use ($course, $table, $by): ServiceTray {
            $states = $this->serviceRead->states($course);
            $plates = Vec\take($this->serviceRead->waiting($course, $table, $states), $this->platesPerTrip($course->getEvent(), $by));

            if ([] === $plates) {
                throw new ApiException(ErrorCode::TableNothingToServe, 'service.table_nothing_to_serve');
            }

            $before = ServiceUndo::before(plates: $plates);
            $tray = new ServiceTray($course, $table->key, $by, $now);
            $this->entityManager->persist($tray);

            foreach ($plates as $plate) {
                $toFollow = $plate->isOwed() ? [] : ServiceRules::holding($plate, $this->serviceRead->states($plate->getCourse()));
                $plate->putOn($tray, $toFollow, $now, $by);
            }

            $this->serviceUndo->recorded($course->getEvent(), 'start', $before, [...ServiceUndo::none(), 'trays' => [$tray->getId()->toRfc4122()]], $by, $now);

            return $tray;
        });
    }

    /** `$saw`, the waiter a lead saw on How it's going, makes it the lead's pause: it acts on the tray as it is now, even one the lead gave away (sc-34107). */
    public function pause(ServiceTray $tray, bool $paused, Expected $expected, Grants $grants, User $by, ?string $saw = null): void
    {
        if (null !== $saw) {
            $grants->require(Permission::ServiceManage);
        }

        $this->write($tray->getEvent(), [$tray], function (DateTimeImmutable $now) use ($tray, $paused, $expected, $by, $grants, $saw): void {
            if (null === $saw) {
                $this->requireTray($tray, $grants, $by, whilePaused: true);
            } elseif (!$tray->isStillWith($saw)) {
                throw $this->given($tray);
            }

            $plates = $this->servicePlateRepository->findOnTray($tray);
            $this->serviceExpectations->plates($tray->getEvent(), $expected, $plates, $tray);

            if ($paused === (null !== $tray->pausedSince()) || [] === $plates || Iter\all($plates, static fn (ServicePlate $plate): bool => PlateStage::Served === $plate->getStage())) {
                throw self::stageInvalid();
            }

            $before = ServiceUndo::before(trays: [$tray]);
            $paused ? $tray->pause($now, $by) : $tray->carryOn($now, $by);
            $this->serviceUndo->recorded($tray->getEvent(), $paused ? 'pause' : 'carryOn', $before, ServiceUndo::none(), $by, $now);
        });
    }

    /** `$saw` is the waiter the lead saw on the tray: one given or carried on since is refused naming who has it now (sc-34107). */
    public function give(ServiceTray $tray, string $to, string $saw, Grants $grants, User $by): void
    {
        $grants->require(Permission::ServiceManage);
        $section = $this->servingTables->find($tray->getEvent(), $tray->getTableKey())?->section;
        $accountOf = $this->rosterNames->accountOf($tray->getEvent());
        $this->write($tray->getEvent(), [$tray], function (DateTimeImmutable $now) use ($tray, $to, $saw, $section, $accountOf, $by): void {
            if (!$tray->isStillWith($saw) || null === $tray->pausedSince()) {
                throw $this->given($tray);
            }

            $plates = $this->servicePlateRepository->findOnTray($tray);

            if ([] === $plates || Iter\all($plates, static fn (ServicePlate $plate): bool => PlateStage::Served === $plate->getStage())) {
                throw self::stageInvalid();
            }

            $waiter = Iter\search(
                Vec\filter_nulls(Vec\map($this->serviceTables->onSection($section), $accountOf)),
                static fn (User $one): bool => $one->getId()->toRfc4122() === $to && $one !== $tray->getWaiter(),
            ) ?? throw $this->invalid('to', 'service.give_to_not_on_section');

            $before = ServiceUndo::before(trays: [$tray]);
            $tray->give($waiter, $now, $by);
            $this->serviceUndo->recorded($tray->getEvent(), ServiceTray::GIVE, $before, ServiceUndo::none(), $by, $now);
        });
    }

    /** @return positive-int */
    public function platesPerTrip(Event $event, User $waiter): int
    {
        $plates = $this->platesPerTripRepository->findOf($event, $waiter)?->getPlates() ?? ServiceRules::PLATES_PER_TRIP;

        return $plates > 0 ? $plates : ServiceRules::PLATES_PER_TRIP;
    }

    /** Only the waiter sets their own number, service.manage included; it changes their next tray, never one already started. */
    public function setPlatesPerTrip(Event $event, string $waiterId, int $plates, Grants $grants, User $by): void
    {
        $grants->require(Permission::ServiceWork);

        if ($waiterId !== $by->getId()->toRfc4122()) {
            throw ApiException::forbidden('service.plates_per_trip_yours');
        }

        if ($plates < ServiceRules::PLATES_PER_TRIP_MIN || $plates > ServiceRules::PLATES_PER_TRIP_MAX) {
            throw $this->invalid('plates', 'service.plates_per_trip_invalid');
        }

        $this->write($event, [], function () use ($event, $by, $plates): void {
            $kept = $this->platesPerTripRepository->findOf($event, $by);

            if (null === $kept) {
                $this->entityManager->persist(new PlatesPerTrip($event, $by, $plates));
            } else {
                $kept->set($plates);
            }
        });
    }

    public function mark(ServiceTray $tray, ServicePlate $plate, string $itemKey, ?ItemMark $mark, Expected $expected, Grants $grants, User $by): void
    {
        $this->write($tray->getEvent(), [$tray, $plate], function (DateTimeImmutable $now) use ($tray, $plate, $itemKey, $mark, $expected, $by, $grants): void {
            $this->requireTray($tray, $grants, $by);
            $this->serviceExpectations->plates($tray->getEvent(), $expected, [$plate], $tray);

            if ($plate->getTray() !== $tray || PlateStage::Dishing !== $plate->getStage()) {
                throw self::stageInvalid();
            }

            $keys = Vec\map($plate->onThePlate(), static fn (array $item): string => $item['key']);

            if (!Iter\contains($keys, $itemKey)) {
                $item = $this->serviceItemRepository->findOneOf($plate->getCourse(), $itemKey);

                $replacement = null === $item ? null : $this->serviceReplacementRepository->findOneFor($plate->getCourse(), $plate->getGuest(), $itemKey);

                if (null !== $item && null !== $replacement) {
                    $this->serviceExpectations->replaced($plate, $item, $replacement, $mark);
                }

                throw $this->invalid('item', 'service.item_not_on_plate');
            }

            $marks = $plate->getMarks();

            if (ItemMark::BringAfter === $mark && Iter\all(Vec\filter($keys, static fn (string $key): bool => $key !== $itemKey), static fn (string $key): bool => isset($marks[$key]) && ItemMark::On !== $marks[$key])) {
                throw new ApiException(ErrorCode::PlateEmpty, 'service.plate_empty');
            }

            $before = ServiceUndo::before(plates: [$plate]);
            $plate->mark($itemKey, $mark, $now);
            $this->serviceUndo->recorded($tray->getEvent(), 'mark', $before, ServiceUndo::none(), $by, $now);
        });
    }

    public function check(ServiceTray $tray, Expected $expected, Grants $grants, User $by): void
    {
        $this->write($tray->getEvent(), [$tray], function (DateTimeImmutable $now) use ($tray, $expected, $by, $grants): void {
            $this->requireTray($tray, $grants, $by);
            $plates = $this->servicePlateRepository->findOnTray($tray);
            $this->serviceExpectations->plates($tray->getEvent(), $expected, $plates, $tray);

            if ([] === $plates || !Iter\all($plates, static fn (ServicePlate $plate): bool => PlateStage::Dishing === $plate->getStage())) {
                throw self::stageInvalid();
            }

            $missing = [];

            foreach ($plates as $plate) {
                foreach ($plate->onThePlate() as $item) {
                    $mark = $plate->getMarks()[$item['key']] ?? null;

                    if (ItemMark::On !== $mark && ItemMark::BringAfter !== $mark) {
                        $missing[] = ['plateId' => $plate->getId()->toRfc4122(), 'item' => $item['key']];
                    }
                }
            }

            if ([] !== $missing) {
                throw new ApiException(ErrorCode::TrayCheckIncomplete, 'service.tray_check_incomplete', members: ['missing' => $missing]);
            }

            $this->stepTray($tray, $plates, PlateStep::Check, $by, $now);
        });
    }

    public function takeOff(ServiceTray $tray, ServicePlate $plate, Expected $expected, Grants $grants, User $by): void
    {
        $this->write($tray->getEvent(), [$tray, $plate], function (DateTimeImmutable $now) use ($tray, $plate, $expected, $by, $grants): void {
            $this->requireTray($tray, $grants, $by);
            $this->serviceExpectations->plates($tray->getEvent(), $expected, [$plate], $tray);

            if ($plate->getTray() !== $tray || !$plate->getStage()->allows(PlateStep::TakeOff)) {
                throw self::stageInvalid();
            }

            $before = ServiceUndo::before(plates: [$plate]);
            $plate->takeOff($now, $by);
            $this->serviceUndo->recorded($tray->getEvent(), 'takeOff', $before, ServiceUndo::none(), $by, $now);
        });
    }

    public function takeToTable(ServiceTray $tray, Expected $expected, Grants $grants, User $by): void
    {
        $this->write($tray->getEvent(), [$tray], function (DateTimeImmutable $now) use ($tray, $expected, $by, $grants): void {
            $this->requireTray($tray, $grants, $by);
            $plates = $this->servicePlateRepository->findOnTray($tray);
            $this->serviceExpectations->plates($tray->getEvent(), $expected, $plates, $tray);

            if ([] === $plates || !Iter\all($plates, static fn (ServicePlate $plate): bool => PlateStage::Checked === $plate->getStage())) {
                throw self::stageInvalid();
            }

            $this->stepTray($tray, $plates, PlateStep::TakeToTable, $by, $now);
        });
    }

    public function tick(ServiceTray $tray, ServicePlate $plate, Expected $expected, Grants $grants, User $by): void
    {
        $this->write($tray->getEvent(), [$tray, $plate], function (DateTimeImmutable $now) use ($tray, $plate, $expected, $by, $grants): void {
            $this->requireTray($tray, $grants, $by);
            $this->serviceExpectations->plates($tray->getEvent(), $expected, [$plate], $tray);

            if ($plate->getTray() !== $tray || PlateStage::OnItsWay !== $plate->getStage()) {
                throw self::stageInvalid();
            }

            $before = ServiceUndo::before(plates: [$plate]);
            $made = $this->served($plate, $by, $now);
            $this->serviceUndo->recorded($tray->getEvent(), 'serve', $before, [...ServiceUndo::none(), 'plates' => $made], $by, $now);
        });
    }

    /** @return array{ticked: int, left: int} every plate On its way but a flagged guest's, who is ticked by their own name */
    public function allServed(ServiceTray $tray, Expected $expected, Grants $grants, User $by): array
    {
        return $this->write($tray->getEvent(), [$tray], function (DateTimeImmutable $now) use ($tray, $expected, $by, $grants): array {
            $this->requireTray($tray, $grants, $by);
            $onTray = $this->servicePlateRepository->findOnTray($tray);
            $this->serviceExpectations->plates($tray->getEvent(), $expected, $onTray, $tray);
            $onItsWay = Vec\filter($onTray, static fn (ServicePlate $plate): bool => PlateStage::OnItsWay === $plate->getStage());

            if ([] === $onItsWay) {
                throw self::stageInvalid();
            }

            $needs = $this->guestNeedsRecord->of(Vec\map($onItsWay, static fn (ServicePlate $plate): Guest => $plate->getGuest()));
            $ticking = Vec\filter($onItsWay, static fn (ServicePlate $plate): bool => !ServiceRules::isFlagged($needs[$plate->getGuest()->getId()->toRfc4122()] ?? GuestNeeds::none()));

            if ([] !== $ticking) {
                $before = ServiceUndo::before(plates: $ticking, trays: [$tray]);
                $made = Vec\flat_map($ticking, fn (ServicePlate $plate): array => $this->served($plate, $by, $now));
                $tray->stepped(PlateStep::Serve, $now, $by);
                $this->serviceUndo->recorded($tray->getEvent(), 'allServed', $before, [...ServiceUndo::none(), 'plates' => $made], $by, $now);
            }

            return ['ticked' => Iter\count($ticking), 'left' => Iter\count($onItsWay) - Iter\count($ticking)];
        });
    }

    public function sendBack(ServicePlate $plate, SentBackReason $reason, Expected $expected, Grants $grants, User $by): void
    {
        $this->requireTableOrTray($plate, $grants, $by);
        $this->write($plate->getEvent(), [$plate], function (DateTimeImmutable $now) use ($plate, $reason, $expected, $by): void {
            $this->serviceExpectations->plates($plate->getEvent(), $expected, [$plate]);

            if (!$plate->getStage()->allows(PlateStep::SendBack)) {
                throw self::stageInvalid();
            }

            $before = ServiceUndo::before(plates: [$plate]);
            $plate->sendBack($reason, $now, $by);
            $this->serviceUndo->recorded($plate->getEvent(), 'sendBack', $before, ServiceUndo::none(), $by, $now);
        });

        if (SentBackReason::AllergyConcern === $reason) {
            $this->serviceChanges->alert($plate, $reason);
        }
    }

    public function undo(Event $event, string $subject, Expected $expected, Grants $grants, User $by): void
    {
        $grants->require(Permission::ServiceWork);
        $this->write($event, [], function (DateTimeImmutable $now) use ($event, $subject, $expected, $grants, $by): void {
            $step = $this->serviceStepRepository->findLastOn($event, $subject) ?? throw ApiException::notFound('access.not_found');

            if ($now->getTimestamp() - $step->getAt()->getTimestamp() > ServiceRules::UNDO_SECONDS) {
                throw new ApiException(ErrorCode::UndoExpired, 'service.undo_expired');
            }

            // A step whose actor is erased (sc-207713) may be the caller's own, so anyone working the service undoes it. A deleted account's (sc-206806) never is.
            $theirs = $step->getBy()?->getId()->equals($by->getId()) ?? $event->isServiceAttributionErased();

            if (!$theirs && !$grants->holds(Permission::ServiceManage)) {
                throw ApiException::permissionRequired(Permission::ServiceManage);
            }

            if (ServiceTray::GIVE === $step->getKind() || Iter\contains(RunOuts::STEPS, $step->getKind())) {
                throw new ApiException(ErrorCode::Conflict, 'service.undo_not_last');
            }

            $this->serviceExpectations->undoing($event, $subject, $expected);

            foreach ($step->getSubjects() as $other) {
                $last = $this->serviceStepRepository->findLastOn($event, $other);

                if (self::PLATE_CHANGE === $last?->getKind()) {
                    throw new ApiException(ErrorCode::Conflict, 'service.undo_plate_changed');
                }

                if (!$last?->getId()->equals($step->getId())) {
                    throw new ApiException(ErrorCode::Conflict, 'service.undo_not_last');
                }
            }

            $this->serviceUndo->restore($step);
            $step->undo();
        });
    }

    /**
     * @template T
     *
     * @param list<object>                  $fresh what the caller loaded before the lock, read again under it
     * @param Closure(DateTimeImmutable): T $work
     *
     * @return T
     */
    private function write(Event $event, array $fresh, Closure $work): mixed
    {
        return $this->serviceWrites->write($event, $fresh, $work);
    }

    private function requireTable(ServicePlate $plate, Grants $grants, User $by): void
    {
        $this->serviceTables->requireYours($grants, $by, $this->servingTables->find($plate->getEvent(), $plate->getTableKey())?->section);
    }

    /** A plate on the tray they started is theirs to finish at its table, even after Team took them off its section (sc-36034). */
    private function requireTableOrTray(ServicePlate $plate, Grants $grants, User $by): void
    {
        $tray = $plate->getTray();

        if (null !== $tray && $tray->isWith($by) && !$tray->wasGivenAwayFrom($by)) {
            $grants->requireServiceAt(ServicePlace::Floor);

            return;
        }

        $this->requireTable($plate, $grants, $by);
    }

    private function requireTray(ServiceTray $tray, Grants $grants, User $by, bool $whilePaused = false): void
    {
        $grants->require(Permission::ServiceWork);

        if ($tray->wasGivenAwayFrom($by)) {
            throw $this->given($tray);
        }

        if (!$whilePaused && null !== $tray->pausedSince()) {
            throw new ApiException(ErrorCode::PlateStageInvalid, 'service.tray_paused');
        }

        $waiter = $tray->getWaiter();

        if (null !== $waiter && !$tray->isWith($by) && !$grants->holds(Permission::ServiceManage)) {
            $name = $this->rosterNames->of($tray->getEvent())($waiter);

            throw new ApiException(ErrorCode::TrayNotYours, 'service.tray_not_yours', members: ['waiter' => ['id' => $waiter->getId()->toRfc4122(), 'name' => $name]], parameters: ['{name}' => $name]);
        }
    }

    /** 409 naming who has the tray now and, when a lead gave it them, who gave it. */
    private function given(ServiceTray $tray): ApiException
    {
        $waiter = $tray->getWaiter() ?? throw self::stageInvalid();
        $nameOf = $this->rosterNames->of($tray->getEvent());
        $name = $nameOf($waiter);
        $give = $tray->given();
        $lead = null === ($give['by'] ?? null) ? null : $this->entityManager->find(User::class, $give['by']);

        return new ApiException(ErrorCode::TrayGiven, 'service.tray_given', members: [
            'waiter' => ['id' => $waiter->getId()->toRfc4122(), 'name' => $name],
            'givenBy' => TrayRead::kept($give['by'] ?? null, $lead, $nameOf),
        ], parameters: ['{name}' => $name]);
    }

    /** @param list<ServicePlate> $plates */
    private function stepTray(ServiceTray $tray, array $plates, PlateStep $step, User $by, DateTimeImmutable $now): void
    {
        $before = ServiceUndo::before(plates: $plates, trays: [$tray]);

        foreach ($plates as $plate) {
            $plate->moved($step, $now, $by);
        }

        $tray->stepped($step, $now, $by);
        $this->serviceUndo->recorded($tray->getEvent(), $step->value, $before, ServiceUndo::none(), $by, $now);
    }

    /** @return list<string> the owed plates it made: the items Brought after, and those left To follow */
    private function served(ServicePlate $plate, User $by, DateTimeImmutable $now): array
    {
        $made = [];
        $plate->moved(PlateStep::Serve, $now, $by);
        $items = Dict\from_entries(Vec\map($plate->getItems(), static fn (array $item): array => [$item['key'], $item]));
        $bringAfter = Vec\filter_nulls(Vec\map(Vec\keys(Dict\filter($plate->getMarks(), static fn (ItemMark $mark): bool => ItemMark::BringAfter === $mark)), static fn (string $key): ?array => $items[$key] ?? null));
        $toFollow = Vec\filter_nulls(Vec\map($plate->getToFollow(), static fn (string $key): ?array => $items[$key] ?? null));

        foreach ([[OwedReason::BringAfter, $bringAfter], [OwedReason::ToFollow, $toFollow]] as [$reason, $owedItems]) {
            if ([] !== $owedItems) {
                $owed = ServicePlate::owed($plate, $owedItems, $reason, $now, $by);
                $this->entityManager->persist($owed);
                $made[] = $owed->getId()->toRfc4122();
            }
        }

        return $made;
    }

    /** @return list<string> */
    private function itemKeys(MenuCourse $course): array
    {
        $entry = Iter\search($this->servingStations->of($course->getEvent())['courses'], static fn (array $one): bool => $one['course']->getId()->equals($course->getId()));

        return [...Vec\map($entry['items'] ?? [], static fn (array $item): string => $item['key']), OrderMaker::CHEFS_CHOICE];
    }

    private function invalid(string $field, string $message): ApiException
    {
        return ApiException::validation([['propertyPath' => $field, 'message' => $this->translator->trans($message), 'code' => ErrorCode::ValidationFailed->value]]);
    }

    private static function stageInvalid(): ApiException
    {
        return new ApiException(ErrorCode::PlateStageInvalid, 'service.plate_stage_invalid');
    }
}
