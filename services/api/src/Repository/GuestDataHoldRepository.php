<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\GuestDataHold;
use App\Entity\Organisation;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<GuestDataHold> */
final class GuestDataHoldRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, GuestDataHold::class);
    }

    public function findOf(Event $event): ?GuestDataHold
    {
        return $this->findOneBy(['event' => $event]);
    }

    /** @return list<GuestDataHold> oldest first */
    public function findIn(Organisation $organisation): array
    {
        return $this->findBy(['organisation' => $organisation], ['heldAt' => 'ASC']);
    }
}
