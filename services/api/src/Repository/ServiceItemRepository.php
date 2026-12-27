<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\MenuCourse;
use App\Entity\ServiceItem;
use App\Enum\ItemState;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<ServiceItem> */
final class ServiceItemRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ServiceItem::class);
    }

    /** @return list<ServiceItem> */
    public function findOfCourse(MenuCourse $course): array
    {
        return $this->findBy(['course' => $course]);
    }

    /** @return list<ServiceItem> every item of the event with a state of its own, of any course */
    public function findOnEvent(Event $event): array
    {
        return $this->findBy(['event' => $event], ['id' => 'ASC']);
    }

    /** @return list<ServiceItem> every item of the event that is run out now, of any course */
    public function findRunOutOn(Event $event): array
    {
        return $this->findBy(['event' => $event, 'state' => ItemState::RunOut], ['id' => 'ASC']);
    }

    public function findOneOf(MenuCourse $course, string $itemKey): ?ServiceItem
    {
        return $this->findOneBy(['course' => $course, 'itemKey' => $itemKey]);
    }
}
