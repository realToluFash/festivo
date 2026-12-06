<?php

declare(strict_types=1);

namespace App\Domain\Guest;

use App\Entity\Event;
use App\Entity\Guest;
use App\Repository\GuestRepository;
use Closure;
use Doctrine\Common\Collections\Collection;
use Doctrine\ORM\EntityManagerInterface;
use Doctrine\ORM\PersistentCollection;
use Generator;
use Psl\Iter;

/** An event's list read a page at a time, every page let go once read, so a list at the ceiling fits in a request's memory beside what it is read for (sc-131206). What the request held before the read stays held, and so does whatever a page linked it to, so nothing held ever reaches a let-go entity through one of its relationships (sc-4027). */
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
        $kept = $this->reachedFrom($held);

        foreach ($this->entityManager->getUnitOfWork()->getIdentityMap() as $entities) {
            foreach ($entities as $entity) {
                if (!isset($kept[\spl_object_id($entity)])) {
                    $this->entityManager->detach($entity);
                }
            }
        }
    }

    /**
     * @param array<int, true> $held
     *
     * @return array<int, true> by object id
     */
    private function reachedFrom(array $held): array
    {
        $kept = $held;
        $next = [];

        foreach ($this->entityManager->getUnitOfWork()->getIdentityMap() as $entities) {
            foreach ($entities as $entity) {
                if (isset($held[\spl_object_id($entity)])) {
                    $next[] = $entity;
                }
            }
        }

        while ([] !== $next) {
            $entity = \array_pop($next);

            if ($this->entityManager->isUninitializedObject($entity)) {
                continue;
            }

            $metadata = $this->entityManager->getClassMetadata($entity::class);

            foreach ($metadata->getAssociationNames() as $association) {
                $value = $metadata->getFieldValue($entity, $association);
                $linked = match (true) {
                    $value instanceof PersistentCollection && !$value->isInitialized() => [],
                    $value instanceof Collection => $value->toArray(),
                    \is_object($value) => [$value],
                    default => [],
                };

                foreach ($linked as $one) {
                    if (!isset($kept[\spl_object_id($one)])) {
                        $kept[\spl_object_id($one)] = true;
                        $next[] = $one;
                    }
                }
            }
        }

        return $kept;
    }
}
