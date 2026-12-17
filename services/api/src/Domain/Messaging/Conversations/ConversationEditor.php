<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Entity\ConversationDone;
use App\Entity\ConversationSender;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\InboundMessage;
use App\Entity\User;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use App\Enum\RealtimeTopic;
use App\Http\Exception\ApiException;
use App\Realtime\RealtimePublisher;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** What a member with messages.manage does to a conversation without answering it (sc-3976): mark it done or waiting, and match a sender to a guest. None of it sends anything, so it works on an event that can no longer send. */
final readonly class ConversationEditor
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private RealtimePublisher $realtimePublisher,
        private ClockInterface $clock,
    ) {
    }

    public function markDone(Event $event, string $key, User $by): void
    {
        $this->assertKnown($event, $key);
        $existing = $this->entityManager->getRepository(ConversationDone::class)->findOneBy(['event' => $event, 'conversation' => $key]);

        if (null !== $existing) {
            $this->entityManager->remove($existing);
            $this->entityManager->flush();
        }

        $this->entityManager->persist(new ConversationDone(Uuid::v7(), $event, $key, $by, $this->clock->now()));
        $this->flushed($event);
    }

    public function markWaiting(Event $event, string $key): void
    {
        $this->assertKnown($event, $key);
        $existing = $this->entityManager->getRepository(ConversationDone::class)->findOneBy(['event' => $event, 'conversation' => $key]);

        if (null !== $existing) {
            $this->entityManager->remove($existing);
        }

        $this->flushed($event);
    }

    /** Choose the guest: the sender's messages move onto the guest, among any they already have, and the sender's later ones land there too. */
    public function match(Event $event, string $senderId, Guest $guest, User $by): void
    {
        $first = $this->inbound($event, $senderId);

        if (null !== $first->getGuest()) {
            throw ApiException::conflict('conversation.already_matched');
        }

        $this->moveSender($event, $first->getSender(), null, $guest, $by);
        $this->flushed($event);
    }

    /** Change guest: the sender's messages on one guest move to another, and so do the ones they send later. */
    public function change(Event $event, Guest $from, string $senderId, Guest $to, User $by): void
    {
        $message = $this->inbound($event, $senderId);

        if (InboundChannel::Page === $message->getChannel() || $message->getGuest()?->getId()->toRfc4122() !== $from->getId()->toRfc4122()) {
            throw ApiException::notFound('access.not_found');
        }

        $this->moveSender($event, $message->getSender(), $from, $to, $by);
        $this->flushed($event);
    }

    private function moveSender(Event $event, string $sender, ?Guest $from, Guest $to, User $by): void
    {
        $messages = $this->entityManager->getRepository(InboundMessage::class)->findBy(['event' => $event, 'sender' => $sender, 'guest' => $from]);

        foreach ($messages as $message) {
            if (InboundChannel::Page !== $message->getChannel() && !$message->getKind()->isWhatsAppAnswer() && InboundKind::TapSilent !== $message->getKind()) {
                $message->setGuest($to);
            }
        }

        $remembered = $this->entityManager->getRepository(ConversationSender::class)->findOneBy(['event' => $event, 'sender' => $sender]);

        if (null === $remembered) {
            $this->entityManager->persist(new ConversationSender(Uuid::v7(), $event, $sender, $to, $by, $this->clock->now()));

            return;
        }

        $remembered->setGuest($to);
        $remembered->setMatchedBy($by);
        $remembered->setMatchedAt($this->clock->now());
    }

    private function inbound(Event $event, string $id): InboundMessage
    {
        $message = Uuid::isValid($id) ? $this->entityManager->getRepository(InboundMessage::class)->findOneBy(['event' => $event, 'id' => $id]) : null;

        if (null === $message || $message->getKind()->isWhatsAppAnswer() || InboundKind::TapSilent === $message->getKind()) {
            throw ApiException::notFound('access.not_found');
        }

        return $message;
    }

    /** A key names a guest, a sender not matched or a message to many of this event, or nothing at all. */
    private function assertKnown(Event $event, string $key): void
    {
        [$kind, $id] = [Str\before($key, ':') ?? '', Str\after($key, ':') ?? ''];
        $known = Uuid::isValid($id) && match ($kind) {
            'guest' => null !== $this->entityManager->getRepository(Guest::class)->findOneBy(['event' => $event, 'id' => $id, 'removedAt' => null]),
            'sender' => null !== $this->entityManager->getRepository(InboundMessage::class)->findOneBy(['event' => $event, 'id' => $id, 'guest' => null]),
            'message' => null !== $this->entityManager->getRepository(GuestMessage::class)->findOneBy(['event' => $event, 'id' => $id]),
            default => false,
        };

        if (!$known) {
            throw ApiException::notFound('access.not_found');
        }
    }

    private function flushed(Event $event): void
    {
        $this->entityManager->flush();
        $this->realtimePublisher->publish(RealtimeTopic::EventReplies, $event->getId()->toRfc4122(), []);
    }
}
