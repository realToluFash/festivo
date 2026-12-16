<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\InboundMessage;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use DateTimeImmutable;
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

    public function whatsAppSessionEnds(Event $event, Uuid $guest, string $number): ?DateTimeImmutable
    {
        return $this->findOneBy(
            ['event' => $event, 'guest' => $guest, 'kind' => [InboundKind::Message, InboundKind::TapReply, InboundKind::TapNoop, InboundKind::TapRepeat, InboundKind::TapSilent], 'channel' => InboundChannel::WhatsApp, 'sender' => $number],
            ['receivedAt' => 'DESC', 'id' => 'DESC'],
        )?->getReceivedAt()->modify('+24 hours') ?: null;
    }
}
