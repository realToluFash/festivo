<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\PlatesPerTrip;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<PlatesPerTrip> */
final class PlatesPerTripRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, PlatesPerTrip::class);
    }

    public function findOf(Event $event, User $waiter): ?PlatesPerTrip
    {
        return $this->findOneBy(['event' => $event, 'waiter' => $waiter]);
    }
}
