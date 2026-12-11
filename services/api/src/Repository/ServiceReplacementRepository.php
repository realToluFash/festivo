<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MenuCourse;
use App\Entity\ServiceReplacement;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<ServiceReplacement> */
final class ServiceReplacementRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ServiceReplacement::class);
    }

    /** @return list<ServiceReplacement> */
    public function findOfCourse(MenuCourse $course): array
    {
        return $this->findBy(['course' => $course], ['id' => 'ASC']);
    }

    /** @return list<ServiceReplacement> */
    public function findOnEvent(Event $event): array
    {
        return $this->findBy(['event' => $event], ['id' => 'ASC']);
    }

    public function findOneFor(MenuCourse $course, Guest $guest, string $itemKey): ?ServiceReplacement
    {
        return $this->findOneBy(['course' => $course, 'guest' => $guest, 'itemKey' => $itemKey]);
    }
}
