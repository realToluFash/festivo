<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\SupportOverride;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\DBAL\LockMode;
use Doctrine\DBAL\Types\Types;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<SupportOverride> */
final class SupportOverrideRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, SupportOverride::class);
    }

    /**
     * Not ended by staff and not past its date at `$at`, newest first.
     *
     * @return list<SupportOverride>
     */
    public function findActiveOf(Uuid $organisationId, DateTimeImmutable $at): array
    {
        /** @var list<SupportOverride> */
        return $this->createQueryBuilder('o')
            ->andWhere('o.organisation = :organisation')
            ->andWhere('o.endedAt IS NULL')
            ->andWhere('o.endsAt > :at')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->setParameter('at', $at, Types::DATETIME_IMMUTABLE)
            ->orderBy('o.addedAt', 'DESC')
            ->getQuery()
            ->getResult();
    }

    /**
     * Every override the organisation has had, running or ended.
     *
     * @return list<SupportOverride>
     */
    public function findOf(Uuid $organisationId): array
    {
        /** @var list<SupportOverride> */
        return $this->createQueryBuilder('o')
            ->andWhere('o.organisation = :organisation')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->orderBy('o.addedAt', 'DESC')
            ->getQuery()
            ->getResult();
    }

    /**
     * Past its date at `$at` without staff ending it, and not yet in the Audit log, locked with its organisation until the transaction ends.
     * The join keeps a soft-deleted organisation's overrides out until it is restored (sc-169216).
     *
     * @return list<SupportOverride>
     */
    public function findLapsedUnrecordedForUpdate(DateTimeImmutable $at): array
    {
        /** @var list<SupportOverride> */
        return $this->createQueryBuilder('o')
            ->select('o', 'org')
            ->innerJoin('o.organisation', 'org')
            ->andWhere('o.endedAt IS NULL')
            ->andWhere('o.endsAt <= :at')
            ->andWhere('o.lapseRecorded = false')
            ->setParameter('at', $at, Types::DATETIME_IMMUTABLE)
            ->orderBy('o.endsAt')
            ->getQuery()
            ->setLockMode(LockMode::PESSIMISTIC_WRITE)
            ->getResult();
    }

    public function findOneOf(Uuid $organisationId, Uuid $id): ?SupportOverride
    {
        /** @var ?SupportOverride */
        return $this->createQueryBuilder('o')
            ->andWhere('o.organisation = :organisation')
            ->andWhere('o.id = :id')
            ->setParameter('organisation', $organisationId, 'uuid')
            ->setParameter('id', $id, 'uuid')
            ->getQuery()
            ->getOneOrNullResult();
    }
}
