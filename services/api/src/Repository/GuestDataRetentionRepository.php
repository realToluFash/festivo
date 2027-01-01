<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\GuestDataRetention;
use App\Entity\Organisation;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<GuestDataRetention> */
final class GuestDataRetentionRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, GuestDataRetention::class);
    }

    public function findFor(Organisation $organisation): ?GuestDataRetention
    {
        return $this->findOneBy(['organisation' => $organisation]);
    }

    /** @return list<GuestDataRetention> each with a period whose run is due, or with none scheduled, which a plan's return to Enterprise or the fixed period's start leaves */
    public function findDueOrUnscheduled(DateTimeImmutable $now): array
    {
        /** @var list<GuestDataRetention> */
        return $this->createQueryBuilder('r')
            ->andWhere('r.periodDays IS NOT NULL OR r.fixedPeriod = true')
            ->andWhere('r.runAt IS NULL OR r.runAt <= :now')
            ->setParameter('now', $now)
            ->orderBy('r.runAt', 'ASC')
            ->getQuery()
            ->getResult();
    }

    /** @return list<Organisation> those created since the fixed period shipped, which have no retention yet */
    public function findOrganisationsWithout(): array
    {
        /** @var list<Organisation> */
        return $this->getEntityManager()->createQueryBuilder()
            ->select('o')
            ->from(Organisation::class, 'o')
            ->leftJoin(GuestDataRetention::class, 'r', 'WITH', 'r.organisation = o')
            ->andWhere('r.id IS NULL')
            ->getQuery()
            ->getResult();
    }
}
