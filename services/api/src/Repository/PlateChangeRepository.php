<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\MenuCourse;
use App\Entity\PlateChange;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<PlateChange> */
final class PlateChangeRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PlateChange::class);
    }

    public function findLatest(MenuCourse $course, Guest $guest): ?PlateChange
    {
        return $this->findOneBy(['course' => $course, 'guest' => $guest], ['madeAt' => 'DESC', 'id' => 'DESC']);
    }

    /**
     * @param list<Guest> $guests
     *
     * @return list<PlateChange> every change for any of the guests, oldest first
     */
    public function findOfGuests(array $guests): array
    {
        return [] === $guests ? [] : $this->findBy(['guest' => $guests], ['madeAt' => 'ASC', 'id' => 'ASC']);
    }

    /** @return list<PlateChange> oldest first */
    public function findOnEvent(Event $event): array
    {
        return $this->findBy(['event' => $event], ['madeAt' => 'ASC', 'id' => 'ASC']);
    }
}
