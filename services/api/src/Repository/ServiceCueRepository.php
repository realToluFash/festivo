<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\ServiceCue;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<ServiceCue> */
final class ServiceCueRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ServiceCue::class);
    }

    public function findOneOf(MenuCourse $course): ?ServiceCue
    {
        return $this->findOneBy(['course' => $course]);
    }

    /** @return list<ServiceCue> */
    public function findOnEvent(Event $event): array
    {
        return $this->findBy(['event' => $event]);
    }
}
