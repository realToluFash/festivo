<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\SubscriptionEnd;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<SubscriptionEnd> */
final class SubscriptionEndRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, SubscriptionEnd::class);
    }
}
