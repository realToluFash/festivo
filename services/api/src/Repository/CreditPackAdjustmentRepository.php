<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\CreditPackAdjustment;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<CreditPackAdjustment> */
final class CreditPackAdjustmentRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, CreditPackAdjustment::class);
    }

    /** @return list<CreditPackAdjustment> in the order the provider made them */
    public function findOn(string $transactionRef): array
    {
        return $this->findBy(['transactionRef' => $transactionRef], ['occurredAt' => 'ASC', 'adjustmentRef' => 'ASC']);
    }
}
