<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Entity\Event;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;

/** One change to a service: under a lock on its event, with any standing run-out choice settled after it (sc-59384), then published as each course's patch (sc-4005) and the room as it now is (sc-4009). */
final readonly class ServiceWrites
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private ClockInterface $clock,
        private ServiceChanges $serviceChanges,
        private RunOuts $runOuts,
    ) {
    }

    /**
     * @template T
     *
     * @param list<object>                  $fresh what the caller loaded before the lock, read again under it
     * @param Closure(DateTimeImmutable): T $work
     *
     * @return T
     */
    public function write(Event $event, array $fresh, Closure $work): mixed
    {
        $before = [];
        $room = null;
        $result = $this->locked($event, $fresh, function (DateTimeImmutable $now) use ($event, $work, &$before, &$room): mixed {
            $before = $this->serviceChanges->reads($event);
            $room = $this->serviceChanges->room($event);
            $result = $work($now);
            $this->entityManager->flush();
            $this->runOuts->settle($event, $now);

            return $result;
        });
        $this->serviceChanges->published($event, $before, $room);

        return $result;
    }

    /**
     * The lock alone, publishing nothing: for a change no course, room or run-out reads, such as a section's queue (sc-36033).
     *
     * @template T
     *
     * @param list<object>                  $fresh what the caller loaded before the lock, read again under it
     * @param Closure(DateTimeImmutable): T $work
     *
     * @return T
     */
    public function locked(Event $event, array $fresh, Closure $work): mixed
    {
        return $this->entityManager->wrapInTransaction(function () use ($event, $fresh, $work): mixed {
            $this->entityManager->lock($event, LockMode::PESSIMISTIC_WRITE);

            foreach ($fresh as $entity) {
                $this->entityManager->refresh($entity);
            }

            $result = $work($this->clock->now());
            $this->entityManager->flush();

            return $result;
        });
    }
}
