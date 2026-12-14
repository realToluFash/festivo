<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\InboundMessage;
use App\Enum\InboundKind;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Symfony\Component\Uid\Uuid;

/** @extends ServiceEntityRepository<InboundMessage> */
final class InboundMessageRepository extends ServiceEntityRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, InboundMessage::class);
    }

    public function latestQuestion(Event $event, Uuid $guest): ?InboundMessage
    {
        return $this->findOneBy(['event' => $event, 'guest' => $guest, 'kind' => InboundKind::Message], ['receivedAt' => 'DESC', 'id' => 'DESC']);
    }
}
