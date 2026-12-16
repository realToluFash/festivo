<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Trial;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<Trial> */
final class TrialRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Trial::class);
    }

    /** The trial the organisation is on now, if it is on one. */
    public function findRunningOf(Uuid $organisationId): ?Trial
    {
        /** @var ?Trial */
        return $this->createQueryBuilder('t')
            ->andWhere('t.organisation = :organisation')
            ->andWhere('t.endedAt IS NULL')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();
    }

    /** The organisation's latest trial, running or ended. */
    public function findLatestOf(Uuid $organisationId): ?Trial
    {
        /** @var ?Trial */
        return $this->createQueryBuilder('t')
            ->andWhere('t.organisation = :organisation')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->orderBy('t.startedAt', 'DESC')
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();
    }

    public function countOf(Uuid $organisationId): int
    {
        return (int) $this->createQueryBuilder('t')
            ->select('COUNT(t.id)')
            ->andWhere('t.organisation = :organisation')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->getQuery()
            ->getSingleScalarResult();
    }

    /** @return list<Trial> every running trial, for the trials run */
    public function findRunning(): array
    {
        /** @var list<Trial> */
        return $this->createQueryBuilder('t')
            ->andWhere('t.endedAt IS NULL')
            ->orderBy('t.endsAt', 'ASC')
            ->getQuery()
            ->getResult();
    }
}
