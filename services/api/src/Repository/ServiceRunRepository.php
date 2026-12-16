<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\ServiceRun;
use App\Enum\EventStatus;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<ServiceRun> */
final class ServiceRunRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ServiceRun::class);
    }

    public function findOneOf(Event $event): ?ServiceRun
    {
        return $this->findOneBy(['event' => $event]);
    }

    /** @return list<Event> the events whose service is started and not ended, and not yet over by `now`; a Draft or a paused one is among them */
    public function findEventsOnBy(DateTimeImmutable $now): array
    {
        /** @var list<Event> */
        return $this->getEntityManager()->createQueryBuilder()
            ->select('event')
            ->from(Event::class, 'event')
            ->join(ServiceRun::class, 'run', 'WITH', 'run.event = event')
            ->where('event.status <> :ended')
            ->andWhere('event.endsAt > :now')
            ->andWhere('run.endedAt IS NULL')
            ->setParameter('ended', EventStatus::Ended->value)
            ->setParameter('now', $now)
            ->getQuery()
            ->getResult();
    }
}
