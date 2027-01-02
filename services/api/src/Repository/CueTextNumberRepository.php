<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\CueTextNumber;
use App\Entity\Event;
use App\Entity\EventLink;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;

/** @extends ServiceEntityRepository<CueTextNumber> */
final class CueTextNumberRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, CueTextNumber::class);
    }

    public function findOnFor(EventLink $link): ?CueTextNumber
    {
        return Type\nullable(Type\instance_of(CueTextNumber::class))->coerce($this->createQueryBuilder('n')
            ->where('n.link = :link AND n.verifiedAt IS NOT NULL')
            ->setParameter('link', $link)
            ->getQuery()
            ->getOneOrNullResult());
    }

    public function findPendingFor(EventLink $link): ?CueTextNumber
    {
        return Type\nullable(Type\instance_of(CueTextNumber::class))->coerce($this->createQueryBuilder('n')
            ->where('n.link = :link AND n.verifiedAt IS NULL')
            ->setParameter('link', $link)
            ->getQuery()
            ->getOneOrNullResult());
    }

    /** @return list<CueTextNumber> */
    public function findOnEvent(Event $event): array
    {
        return Type\vec(Type\instance_of(CueTextNumber::class))->coerce($this->createQueryBuilder('n')
            ->innerJoin('n.link', 'l')
            ->where('l.event = :event')
            ->setParameter('event', $event)
            ->getQuery()
            ->getResult());
    }

    /** @return list<CueTextNumber> every number on, across events, for the sweep */
    public function findAllOn(): array
    {
        return Type\vec(Type\instance_of(CueTextNumber::class))->coerce($this->createQueryBuilder('n')
            ->where('n.verifiedAt IS NOT NULL')
            ->getQuery()
            ->getResult());
    }

    /** @return list<CueTextNumber> */
    public function findAllPending(): array
    {
        return Type\vec(Type\instance_of(CueTextNumber::class))->coerce($this->createQueryBuilder('n')
            ->where('n.verifiedAt IS NULL')
            ->getQuery()
            ->getResult());
    }

    /** @return list<CueTextNumber> on or pending, for a STOP from the number */
    public function findByNumber(string $number): array
    {
        return Type\vec(Type\instance_of(CueTextNumber::class))->coerce($this->findBy(['number' => $number]));
    }
}
