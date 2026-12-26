<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\MenuCourse;
use App\Entity\ServiceAsk;
use App\Entity\ServiceItem;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<ServiceAsk> */
final class ServiceAskRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ServiceAsk::class);
    }

    /** @return list<ServiceAsk> */
    public function findOfCourse(MenuCourse $course): array
    {
        return $this->findBy(['course' => $course], ['askedAt' => 'ASC', 'id' => 'ASC']);
    }

    /** @return list<ServiceAsk> the item's asks since it last ran out */
    public function findOfRunOut(ServiceItem $item, DateTimeImmutable $runOutAt): array
    {
        return $this->findBy(['course' => $item->getCourse(), 'itemKey' => $item->getItemKey(), 'runOutAt' => $runOutAt], ['askedAt' => 'ASC', 'id' => 'ASC']);
    }

    /** @return list<ServiceAsk> */
    public function findOpenOf(ServiceItem $item): array
    {
        return $this->findBy(['course' => $item->getCourse(), 'itemKey' => $item->getItemKey(), 'ended' => null], ['askedAt' => 'ASC', 'id' => 'ASC']);
    }
}
