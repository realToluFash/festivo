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
use Psl\Regex;
use Psl\Str;
use Psl\Vec;
use Symfony\Contracts\Translation\TranslatorInterface;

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
        private TranslatorInterface $translator,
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

    /** @return array<string, string> each place's name, by key, as the log records it and the clients read it: a row as a row, a block by its first and last seat */
    public function names(SeatingSection $section): array
    {
        $places = $this->orders($section->getPlan()->getEvent())[$section->getId()->toRfc4122()] ?? [];

        return Dict\from_entries(Vec\map($places, fn (ServingTable $one): array => [$one->key, $this->nameOf($one)]));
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

    /** Seats named alike with a number ("Seat 1" … "Seat 10") read by their numbers, as servingPlaceWords reads them on the clients. */
    private function nameOf(ServingTable $one): string
    {
        if (null !== $one->name) {
            return 'row' === $one->kind ? $this->translator->trans('service.place.row', ['label' => $one->name]) : $one->name;
        }

        $first = $one->seats[0] ?? '';
        $last = Iter\last($one->seats) ?? $first;

        if (Iter\count($one->seats) <= 1) {
            return $first;
        }

        $numbered = Vec\map($one->seats, static fn (string $seat): ?array => Regex\first_match(Str\trim($seat), '/^(?<stem>.*\S)\s+(?<number>\d+)$/u'));
        $stem = $numbered[0]['stem'] ?? null;

        if (null !== $stem && Iter\all($numbered, static fn (?array $match): bool => null !== $match && ($match['stem'] ?? null) === $stem)) {
            return $this->translator->trans('service.place.seats', ['first' => $numbered[0]['number'] ?? $first, 'last' => Iter\last($numbered)['number'] ?? $last]);
        }

        return $this->translator->trans('service.place.span', ['first' => $first, 'last' => $last]);
    }
}
