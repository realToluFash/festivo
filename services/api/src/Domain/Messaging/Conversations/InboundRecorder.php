<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\Conversations\Model\InboundMatch;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\InboundMessage;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use App\Enum\RealtimeTopic;
use App\Realtime\RealtimePublisher;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use Psl\Str;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\Uid\Uuid;

/** Keeps what a guest or an unknown sender wrote to an event (sc-3976), once per provider id, and tells the event's Messages to ask again. */
final readonly class InboundRecorder
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private RealtimePublisher $realtimePublisher,
        private ClockInterface $clock,
    ) {
    }

    public function has(string $providerId): bool
    {
        return null !== $this->entityManager->getRepository(InboundMessage::class)->findOneBy(['providerId' => $providerId]);
    }

    public function record(InboundMatch $match, InboundChannel $channel, InboundKind $kind, string $sender, string $body, int $attachmentsDropped = 0, ?string $providerId = null, #[SensitiveParameter] ?string $pageTokenHash = null): ?InboundMessage
    {
        if (null !== $providerId && $this->has($providerId)) {
            return null;
        }

        $event = $this->entityManager->getReference(Event::class, Uuid::fromString($match->eventId)) ?? throw new LogicException('An event reference is never null.');
        $guest = null === $match->guestId ? null : $this->entityManager->getReference(Guest::class, Uuid::fromString($match->guestId));
        $message = new InboundMessage(
            Uuid::v7(),
            $event,
            $guest,
            $channel,
            $kind,
            $sender,
            Str\slice($body, 0, InboundMessage::BODY_MAXIMUM),
            $attachmentsDropped,
            $match->sharedBy,
            $providerId,
            $this->clock->now(),
            $pageTokenHash,
        );

        $this->entityManager->persist($message);
        $this->entityManager->flush();
        if (null === $pageTokenHash) {
            $this->realtimePublisher->publish(RealtimeTopic::EventReplies, $match->eventId, []);
        }

        return $message;
    }
}
