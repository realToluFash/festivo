<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\CreditsWarning;
use App\Entity\Event;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;

/** @extends ServiceEntityRepository<CreditsWarning> */
final class CreditsWarningRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, CreditsWarning::class);
    }

    /** @return list<CreditsWarning> the event's warnings still standing, in the order their sends go */
    public function findStandingOn(Event $event): array
    {
        return Type\vec(Type\instance_of(CreditsWarning::class))->coerce($this->createQueryBuilder('warning')
            ->where('warning.event = :event')
            ->andWhere('warning.clearedAt IS NULL')
            ->setParameter('event', $event)
            ->orderBy('warning.sendsAt', 'ASC')
            ->addOrderBy('warning.message', 'ASC')
            ->getQuery()
            ->getResult());
    }
}
