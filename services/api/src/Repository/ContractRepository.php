<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Contract;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<Contract> */
final class ContractRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Contract::class);
    }

    /** The term the organisation is on or will be on next: the one started and not ended, else the earliest still to start. */
    public function findCurrentOf(Uuid $organisationId): ?Contract
    {
        /** @var ?Contract */
        return $this->createQueryBuilder('c')
            ->andWhere('c.organisation = :organisation')
            ->andWhere('c.endedAt IS NULL')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->orderBy('c.startsOn', 'ASC')
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();
    }

    /** The contract one member of staff saved under an Idempotency-Key since `$since` (sc-121133). */
    public function findSavedWith(Uuid $agentId, string $saveKey, DateTimeImmutable $since): ?Contract
    {
        /** @var ?Contract */
        return $this->createQueryBuilder('c')
            ->andWhere('c.agentId = :agent')
            ->andWhere('c.saveKey = :key')
            ->andWhere('c.createdAt >= :since')
            ->setParameter('agent', $agentId, 'uuid')
            ->setParameter('key', $saveKey)
            ->setParameter('since', $since, Types::DATETIME_IMMUTABLE)
            ->getQuery()
            ->getOneOrNullResult();
    }

    /** A term that starts after `$contract` ends: staff renewed it. */
    public function findFollowing(Contract $contract): ?Contract
    {
        /** @var ?Contract */
        return $this->createQueryBuilder('c')
            ->andWhere('c.organisation = :organisation')
            ->andWhere('c.startsOn > :ends')
            ->andWhere('c.endedAt IS NULL')
            ->setParameter('organisation', $contract->getOrganisation()->getId(), 'uuid')
            ->setParameter('ends', $contract->getEndsOn(), Types::DATE_IMMUTABLE)
            ->orderBy('c.startsOn', 'ASC')
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();
    }

    /** The term that takes over the day after `$contract` ends: one starting by that day and running past it, whether staff renewed or replaced it. */
    public function findSuccessor(Contract $contract): ?Contract
    {
        /** @var ?Contract */
        return $this->createQueryBuilder('c')
            ->andWhere('c.organisation = :organisation')
            ->andWhere('c.id != :contract')
            ->andWhere('c.startsOn <= :next')
            ->andWhere('c.endsOn >= :next')
            ->andWhere('c.endedAt IS NULL')
            ->setParameter('organisation', $contract->getOrganisation()->getId(), 'uuid')
            ->setParameter('contract', $contract->getId(), 'uuid')
            ->setParameter('next', $contract->getEndsOn()->modify('+1 day'), Types::DATE_IMMUTABLE)
            ->orderBy('c.startsOn', 'DESC')
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();
    }

    /** @return list<Contract> every term not yet ended, for the hourly run */
    public function findOpen(): array
    {
        return $this->findBy(['endedAt' => null], ['startsOn' => 'ASC']);
    }

    /** The term the organisation is on now: started and not yet ended. */
    public function findRunningOf(Uuid $organisationId): ?Contract
    {
        /** @var ?Contract */
        return $this->createQueryBuilder('c')
            ->andWhere('c.organisation = :organisation')
            ->andWhere('c.startedAt IS NOT NULL')
            ->andWhere('c.endedAt IS NULL')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->orderBy('c.startsOn', 'DESC')
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();
    }
}
