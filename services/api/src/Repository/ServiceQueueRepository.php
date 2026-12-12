<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\SeatingSection;
use App\Entity\ServiceQueue;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Dict;
use Psl\Vec;

/** @extends ServiceEntityRepository<ServiceQueue> */
final class ServiceQueueRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ServiceQueue::class);
    }

    /** @return array<string, ServiceQueue> by section id */
    public function findOnEvent(Event $event): array
    {
        return Dict\from_entries(Vec\map(
            $this->findBy(['event' => $event]),
            static fn (ServiceQueue $queue): array => [$queue->getSection()->getId()->toRfc4122(), $queue],
        ));
    }

    public function findOneOf(SeatingSection $section): ?ServiceQueue
    {
        return $this->findOneBy(['section' => $section]);
    }
}
