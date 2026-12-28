<?php

declare(strict_types=1);

namespace App\Repository;

use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\InboundMessage;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use DateTimeImmutable;
use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\Persistence\ManagerRegistry;
use Psl\Type;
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

    /** @return list<InboundMessage> */
    public function sentFromPage(Guest $guest): array
    {
        return $this->findBy(
            ['event' => $guest->getEvent(), 'guest' => $guest, 'channel' => InboundChannel::Page, 'kind' => InboundKind::Message],
            ['receivedAt' => 'ASC', 'id' => 'ASC'],
        );
    }

    public function whatsAppSessionEnds(Event $event, Uuid $guest, string $number): ?DateTimeImmutable
    {
        return $this->findOneBy(
            ['event' => $event, 'guest' => $guest, 'kind' => [InboundKind::Message, InboundKind::TapReply, InboundKind::TapNoop, InboundKind::TapRepeat, InboundKind::TapSilent], 'channel' => InboundChannel::WhatsApp, 'sender' => $number],
            ['receivedAt' => 'DESC', 'id' => 'DESC'],
        )?->getReceivedAt()->modify('+24 hours') ?: null;
    }

    public function countedPageMessageAt(string $eventId, DateTimeImmutable $cutoff, int $limit, ?string $tokenHash = null): ?DateTimeImmutable
    {
        $query = $this->createQueryBuilder('m')
            ->select('m.receivedAt')
            ->where('IDENTITY(m.event) = :eventId AND m.channel = :channel AND m.receivedAt > :cutoff')
            ->setParameter('eventId', $eventId)
            ->setParameter('channel', InboundChannel::Page->value)
            ->setParameter('cutoff', $cutoff)
            ->orderBy('m.receivedAt', 'DESC')
            ->addOrderBy('m.id', 'DESC')
            ->setFirstResult($limit - 1)
            ->setMaxResults(1);

        if (null !== $tokenHash) {
            $query->andWhere('m.pageTokenHash = :tokenHash')->setParameter('tokenHash', $tokenHash);
        }

        $result = $query->getQuery()->getOneOrNullResult();

        return null === $result ? null : Type\shape(['receivedAt' => Type\instance_of(DateTimeImmutable::class)])->coerce($result)['receivedAt'];
    }
}
