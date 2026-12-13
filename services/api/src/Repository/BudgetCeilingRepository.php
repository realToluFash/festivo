<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\BudgetCeiling;
use App\Entity\Event;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<BudgetCeiling> */
final class BudgetCeilingRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, BudgetCeiling::class);
    }

    /** @return list<BudgetCeiling> */
    public function findOnEvent(Event $event): array
    {
        return $this->findBy(['event' => $event], ['id' => 'ASC']);
    }

    public function anyOnEvent(Event $event): bool
    {
        return null !== $this->findOneBy(['event' => $event]);
    }
}
