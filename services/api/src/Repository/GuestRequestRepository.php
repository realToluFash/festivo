<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\GuestRequest;
use App\Enum\RequestKind;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<GuestRequest> */
final class GuestRequestRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, GuestRequest::class);
    }

    public function findOneInEvent(Event $event, string $id): ?GuestRequest
    {
        return Uuid::isValid($id) ? $this->findOneBy(['event' => $event, 'id' => Uuid::fromString($id)]) : null;
    }

    /** @return list<GuestRequest> oldest first */
    public function findOnEvent(Event $event): array
    {
        return $this->findBy(['event' => $event], ['openedAt' => 'ASC', 'id' => 'ASC']);
    }

    /** @return list<GuestRequest> oldest first */
    public function findOfKind(Event $event, RequestKind $kind): array
    {
        return $this->findBy(['event' => $event, 'kind' => $kind], ['openedAt' => 'ASC', 'id' => 'ASC']);
    }
}
