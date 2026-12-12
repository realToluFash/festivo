<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\StationSpell;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<StationSpell> */
final class StationSpellRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, StationSpell::class);
    }

    /** @return list<StationSpell> on the stations of the seating plan's sections, at any moment between the two */
    public function findOnSectionsDuring(Event $event, DateTimeImmutable $from, DateTimeImmutable $to): array
    {
        /** @var list<StationSpell> */
        return $this->createQueryBuilder('spell')
            ->addSelect('station', 'person')
            ->innerJoin('spell.station', 'station')
            ->innerJoin('spell.person', 'person')
            ->where('station.event = :event')
            ->andWhere('station.section IS NOT NULL')
            ->andWhere('spell.since <= :to')
            ->andWhere('spell.until IS NULL OR spell.until > :from')
            ->setParameter('event', $event->getId())
            ->setParameter('from', $from, 'datetime_ms_immutable')
            ->setParameter('to', $to, 'datetime_ms_immutable')
            ->getQuery()
            ->getResult();
    }
}
