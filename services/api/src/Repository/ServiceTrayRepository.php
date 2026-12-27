<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\ServicePlate;
use App\Entity\ServiceTray;
use App\Enum\PlateStage;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Str;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<ServiceTray> */
final class ServiceTrayRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, ServiceTray::class);
    }

    public function findOneInEvent(Event $event, string $id): ?ServiceTray
    {
        return Uuid::isValid($id) ? $this->findOneBy(['event' => $event, 'id' => Uuid::fromString($id)]) : null;
    }

    /**
     * @param list<string> $ids
     *
     * @return list<ServiceTray> oldest first
     */
    public function findIn(array $ids): array
    {
        return [] === $ids ? [] : $this->findBy(['id' => $ids], ['id' => 'ASC']);
    }

    /** @return list<ServiceTray> every tray of the event, oldest first */
    public function findOnEvent(Event $event): array
    {
        return $this->findBy(['event' => $event], ['id' => 'ASC']);
    }

    /** @return list<ServiceTray> the event's trays with a plate still to serve, oldest first */
    public function findOpenOn(Event $event): array
    {
        /** @var list<ServiceTray> */
        return $this->createQueryBuilder('t')
            ->where('t.event = :event')
            ->andWhere(Str\format('EXISTS (SELECT 1 FROM %s p WHERE p.tray = t AND p.stage <> :served)', ServicePlate::class))
            ->setParameter('event', $event)
            ->setParameter('served', PlateStage::Served)
            ->orderBy('t.id', 'ASC')
            ->getQuery()
            ->getResult();
    }
}
