<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\CueText;
use App\Entity\CueTextNumber;
use App\Entity\Event;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;

/** @extends ServiceEntityRepository<CueText> */
final class CueTextRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, CueText::class);
    }

    /** @return list<CueText> */
    public function findFor(CueTextNumber $number): array
    {
        return Type\vec(Type\instance_of(CueText::class))->coerce($this->findBy(['number' => $number]));
    }

    /**
     * Sent texts on the event's items with no correction yet, measured from the start they gave (sc-14700).
     *
     * @return list<CueText>
     */
    public function findCorrectableOn(Event $event): array
    {
        return Type\vec(Type\instance_of(CueText::class))->coerce($this->createQueryBuilder('t')
            ->join('t.item', 'i')
            ->where('i.event = :event')
            ->andWhere('t.sent = true')
            ->andWhere('t.saidStartsAt IS NOT NULL')
            ->andWhere('t.correction IS NULL')
            ->setParameter('event', $event)
            ->getQuery()
            ->getResult());
    }
}
