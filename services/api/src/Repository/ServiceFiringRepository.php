<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\ServiceFiring;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<ServiceFiring> */
final class ServiceFiringRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ServiceFiring::class);
    }

    /** @return list<ServiceFiring> */
    public function findOfCourse(MenuCourse $course): array
    {
        return $this->findBy(['course' => $course]);
    }

    /** @return list<ServiceFiring> */
    public function findOnEvent(Event $event): array
    {
        return $this->findBy(['event' => $event], ['firedAt' => 'ASC']);
    }

    /** @return array<string, DateTimeImmutable> by course id, when each course fired was first fired */
    public function firstFiredOn(Event $event): array
    {
        $at = [];

        foreach ($this->findOnEvent($event) as $firing) {
            $at[$firing->getCourse()->getId()->toRfc4122()] ??= $firing->getFiredAt();
        }

        return $at;
    }

    public function anyOf(MenuCourse $course): bool
    {
        return null !== $this->findOneBy(['course' => $course]);
    }

    public function anyOn(Event $event): bool
    {
        return null !== $this->findOneBy(['event' => $event]);
    }

    /** @return list<ServiceFiring> */
    public function findAtTable(Event $event, string $tableKey): array
    {
        return $this->findBy(['event' => $event, 'tableKey' => $tableKey]);
    }

    public function findOneAt(MenuCourse $course, string $tableKey): ?ServiceFiring
    {
        return $this->findOneBy(['course' => $course, 'tableKey' => $tableKey]);
    }
}
