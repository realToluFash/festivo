<?php

declare(strict_types=1);

namespace App\Domain\Guest;

use App\Entity\Event;
use App\Entity\Guest;
use App\Repository\GuestRepository;
use Closure;
use Doctrine\ORM\EntityManagerInterface;
use Generator;
use Psl\Iter;

/** An event's list read a page at a time, every page let go once read, so a list at the ceiling fits in a request's memory beside what it is read for (sc-131206). What the request held before the read stays held, so a later flush never meets a let-go entity through one of its relationships. */
final readonly class GuestListPages
{
    private const int PAGE = 500;

    public function __construct(
        private GuestRepository $guestRepository,
        private EntityManagerInterface $entityManager,
    ) {
    }

    /** @return Generator<int, array{hosts: list<Guest>, companions: list<Guest>}> the hosts in the list's order, each page with their companions still on it */
    public function hosts(Event $event): Generator
    {
        yield from $this->read(function (?Guest $after) use ($event): array {
            $hosts = $this->guestRepository->findHostsOnListAfter($event, $after, self::PAGE);

            return [$hosts, ['hosts' => $hosts, 'companions' => $this->guestRepository->findCompanionsOnListOf($hosts)]];
        });
    }

    /** @return Generator<int, list<Guest>> hosts and companions alike, in the list's order, as {@see GuestRepository::findOnList} has them */
    public function everybody(Event $event): Generator
    {
        yield from $this->read(function (?Guest $after) use ($event): array {
            $people = $this->guestRepository->findOnListAfter($event, $after, self::PAGE);

            return [$people, $people];
        });
    }

    /**
     * @template T
     *
     * @param Closure(?Guest): array{list<Guest>, T} $next the page after a guest, by the guests it is ordered by, and what is handed on of it
     *
     * @return Generator<int, T>
     */
    private function read(Closure $next): Generator
    {
        $held = $this->held();

        $after = null;

        while (true) {
            [$ordered, $page] = $next($after);

            if ([] === $ordered) {
                return;
            }

            try {
                yield $page;
            } finally {
                $this->letGo($held);
            }

            $after = Iter\last($ordered);
        }
    }

    /** @return array<int, true> by object id */
    private function held(): array
    {
        $held = [];

        foreach ($this->entityManager->getUnitOfWork()->getIdentityMap() as $entities) {
            foreach ($entities as $entity) {
                $held[\spl_object_id($entity)] = true;
            }
        }

        return $held;
    }

    /** @param array<int, true> $held */
    private function letGo(array $held): void
    {
        foreach ($this->entityManager->getUnitOfWork()->getIdentityMap() as $entities) {
            foreach ($entities as $entity) {
                if (!isset($held[\spl_object_id($entity)])) {
                    $this->entityManager->detach($entity);
                }
            }
        }
    }
}
