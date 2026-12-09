<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\Seating\Interfaces\SectionsFollowerInterface;
use App\Domain\Service\Model\ServingTable;
use App\Domain\Staff\RosterNames;
use App\Entity\Event;
use App\Entity\SeatingPlan;
use App\Entity\SeatingSection;
use App\Entity\ServiceQueue;
use App\Entity\User;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingSectionRepository;
use App\Repository\ServiceQueueRepository;
use Closure;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Vec;

/**
 * @phpstan-type QueueRead array{section: array{id: string, name: string}, places: list<string>, version: int, changed: array{by: array{id: string, name: string}, at: string}|null}
 */
final readonly class QueueOrders implements SectionsFollowerInterface
{
    public function __construct(
        private ServingTables $servingTables,
        private ServiceQueueRepository $serviceQueueRepository,
        private SeatingPlanRepository $seatingPlanRepository,
        private SeatingSectionRepository $seatingSectionRepository,
        private RosterNames $rosterNames,
        private EntityManagerInterface $entityManager,
    ) {
    }

    /** @return array<string, list<ServingTable>> each section's queue, by section id */
    public function orders(Event $event): array
    {
        return $this->ordersOf($event, $this->servingTables->of($event));
    }

    /** @return list<string> */
    public function keys(SeatingSection $section): array
    {
        return QueuePlaces::keys($this->orders($section->getPlan()->getEvent())[$section->getId()->toRfc4122()] ?? []);
    }

    /** @return array<string, string> each place's name, by key, as the log records it: a block by its first and last seat */
    public function names(SeatingSection $section): array
    {
        $places = $this->orders($section->getPlan()->getEvent())[$section->getId()->toRfc4122()] ?? [];

        return Dict\from_entries(Vec\map($places, static fn (ServingTable $one): array => [
            $one->key,
            $one->name ?? Str\join(Vec\unique([$one->seats[0] ?? '', $one->seats[Iter\count($one->seats) - 1] ?? '']), '–'),
        ]));
    }

    /** @return list<QueueRead> every section with a table, in the plan's section order */
    public function of(Event $event): array
    {
        $plan = $this->seatingPlanRepository->findOneForEvent($event);

        if (null === $plan) {
            return [];
        }

        $orders = $this->orders($event);
        $kept = $this->serviceQueueRepository->findOnEvent($event);
        $nameOf = $this->rosterNames->of($event);

        return Vec\filter_nulls(Vec\map($this->seatingSectionRepository->findInPlan($plan), static function (SeatingSection $section) use ($orders, $kept, $nameOf): ?array {
            $id = $section->getId()->toRfc4122();
            $places = $orders[$id] ?? [];

            return [] === $places ? null : self::read($section, $places, $kept[$id] ?? null, $nameOf);
        }));
    }

    /** @return QueueRead */
    public function readOf(SeatingSection $section): array
    {
        $event = $section->getPlan()->getEvent();

        return self::read($section, $this->orders($event)[$section->getId()->toRfc4122()] ?? [], $this->serviceQueueRepository->findOneOf($section), $this->rosterNames->of($event));
    }

    public function following(SeatingPlan $plan): Closure
    {
        $event = $plan->getEvent();
        $before = $this->servingTables->of($event);

        return function () use ($event, $before): void {
            $after = $this->servingTables->of($event);

            if (QueuePlaces::membership($before) === QueuePlaces::membership($after)) {
                return;
            }

            $this->entityManager->lock($event, LockMode::PESSIMISTIC_WRITE);
            $kept = $this->serviceQueueRepository->findOnEvent($event);

            foreach ($kept as $queue) {
                $this->entityManager->refresh($queue);
            }

            $was = $this->ordersOf($event, $before);
            $now = $this->ordersOf($event, $after);
            $plan = $this->seatingPlanRepository->findOneForEvent($event);

            foreach (null === $plan ? [] : $this->seatingSectionRepository->findInPlan($plan) as $section) {
                $id = $section->getId()->toRfc4122();
                $order = QueuePlaces::keys(QueuePlaces::reconciled(QueuePlaces::keys($was[$id] ?? []), $now[$id] ?? []));
                $queue = $kept[$id] ?? null;

                if (null !== $queue) {
                    $queue->follow($order);
                } elseif ($order !== QueuePlaces::keys(QueuePlaces::startingOrder($now[$id] ?? []))) {
                    $this->entityManager->persist(new ServiceQueue($event, $section, $order));
                }
            }

            $this->entityManager->flush();
        };
    }

    /**
     * @param list<ServingTable> $tables
     *
     * @return array<string, list<ServingTable>>
     */
    private function ordersOf(Event $event, array $tables): array
    {
        $kept = $this->serviceQueueRepository->findOnEvent($event);
        $bySection = Dict\group_by(Vec\filter($tables, static fn (ServingTable $one): bool => null !== $one->section), static fn (ServingTable $one): string => $one->section?->getId()->toRfc4122() ?? '');

        return Dict\map_with_key($bySection, static fn (string $id, array $theirs): array => QueuePlaces::reconciled(($kept[$id] ?? null)?->getPlaces(), $theirs));
    }

    /**
     * @param list<ServingTable>    $places
     * @param Closure(User): string $nameOf
     *
     * @return QueueRead
     */
    private static function read(SeatingSection $section, array $places, ?ServiceQueue $queue, Closure $nameOf): array
    {
        $by = $queue?->getChangedBy();
        $at = $queue?->getChangedAt();

        return [
            'section' => ['id' => $section->getId()->toRfc4122(), 'name' => $section->getName()],
            'places' => QueuePlaces::keys($places),
            'version' => $queue?->getVersion() ?? 0,
            'changed' => null === $by || null === $at ? null : ['by' => ['id' => $by->getId()->toRfc4122(), 'name' => $nameOf($by)], 'at' => $at->format(\DATE_RFC3339_EXTENDED)],
        ];
    }
}
