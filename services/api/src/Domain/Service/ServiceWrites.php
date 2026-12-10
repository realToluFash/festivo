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
        $result = $this->entityManager->wrapInTransaction(function () use ($event, $fresh, $work, &$before, &$room): mixed {
            $this->entityManager->lock($event, LockMode::PESSIMISTIC_WRITE);

            foreach ($fresh as $entity) {
                $this->entityManager->refresh($entity);
            }

            $before = $this->serviceChanges->reads($event);
            $room = $this->serviceChanges->room($event);
            $now = $this->clock->now();
            $result = $work($now);
            $this->entityManager->flush();
            $this->runOuts->settle($event, $now);
            $this->entityManager->flush();

            return $result;
        });
        $this->serviceChanges->published($event, $before, $room);

        return $result;
    }
}
