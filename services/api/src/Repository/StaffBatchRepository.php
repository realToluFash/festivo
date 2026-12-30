<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\StaffBatch;
use App\Entity\User;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<StaffBatch> */
final class StaffBatchRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, StaffBatch::class);
    }

    public function findWith(Event $event, User $by, string $key): ?StaffBatch
    {
        return $this->findOneBy(['event' => $event, 'addedBy' => $by, 'idempotencyKey' => $key]);
    }

    public function countAddedBefore(DateTimeImmutable $since): int
    {
        return (int) $this->createQueryBuilder('b')
            ->select('COUNT(b.id)')
            ->where('b.addedAt < :since')
            ->setParameter('since', $since)
            ->getQuery()
            ->getSingleScalarResult();
    }
}
