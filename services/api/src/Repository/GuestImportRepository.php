<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\GuestImport;
use App\Entity\User;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;

/** @extends ServiceEntityRepository<GuestImport> */
final class GuestImportRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, GuestImport::class);
    }

    public function findWith(Event $event, User $by, string $key): ?GuestImport
    {
        return $this->findOneBy(['event' => $event, 'importedBy' => $by, 'idempotencyKey' => $key]);
    }

    /** @return list<GuestImport> newest first */
    public function findOfEvent(Event $event): array
    {
        return $this->findBy(['event' => $event], ['importedAt' => 'DESC', 'id' => 'DESC']);
    }
}
