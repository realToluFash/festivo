<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\GuestMessages\GuestMessageSerialiser;
use App\Entity\ConversationSender;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\InboundMessage;
use App\Enum\GuestChannel;
use App\Enum\GuestMessageKind;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use App\Enum\NotificationDeliveryStatus;
use App\Repository\GuestMessageRepository;
use DateTimeInterface;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;

/** One guest's or one sender's conversation (sc-3976): what they wrote, on which channel and when, and the hosts' answers with who sent them and each notice's delivery. */
final readonly class ConversationReader
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private GuestMessageRepository $guestMessageRepository,
        private GuestMessageSerialiser $guestMessageSerialiser,
        private ConversationList $conversationList,
    ) {
    }

    /** @return array<string, mixed> */
    public function guest(Event $event, Guest $guest, bool $addresses): array
    {
        $inbound = $this->entityManager->getRepository(InboundMessage::class)->findBy(['event' => $event, 'guest' => $guest], ['receivedAt' => 'ASC', 'id' => 'ASC']);
        $answers = Vec\filter($this->guestMessageRepository->findAnswersOn($event), static fn (GuestMessage $answer): bool => $answer->getChosenGuestIds() === [$guest->getId()->toRfc4122()]);
        $items = Vec\sort_by(
            [...Vec\map($inbound, fn (InboundMessage $message): array => $this->inbound($message, $addresses)), ...Vec\map($answers, fn (GuestMessage $answer): array => $this->answer($answer, $addresses))],
            static fn (array $item): string => Type\string()->coerce($item['at']),
        );
        $key = 'guest:' . $guest->getId()->toRfc4122();

        return [
            'key' => $key,
            'kind' => 'guest',
            'guestId' => $guest->getId()->toRfc4122(),
            'name' => $guest->getFullName(),
            ...($addresses ? ['address' => $guest->getEmail() ?? $guest->getMobile()] : []),
            'items' => $items,
            'senders' => $this->senders($event, $guest, $inbound, $addresses),
            'noticeChannels' => Vec\map($this->noticeChannels($event, $guest), static fn (GuestChannel $channel): string => $channel->value),
            'done' => $this->done($event, $key),
        ];
    }

    /** @return array<string, mixed> */
    public function sender(Event $event, InboundMessage $first, bool $addresses): array
    {
        $inbound = $this->entityManager->getRepository(InboundMessage::class)->findBy(['event' => $event, 'guest' => null, 'sender' => $first->getSender()], ['receivedAt' => 'ASC', 'id' => 'ASC']);
        $key = 'sender:' . $first->getId()->toRfc4122();

        return [
            'key' => $key,
            'kind' => 'sender',
            'senderId' => $first->getId()->toRfc4122(),
            ...($addresses ? ['address' => $first->getSender()] : []),
            'items' => Vec\map($inbound, fn (InboundMessage $message): array => $this->inbound($message, $addresses)),
            'noticeChannels' => [],
            'done' => $this->done($event, $key),
        ];
    }

    /**
     * The channels Soirely tells the guest on that the hosts answered: the channel of their latest message; when that came from their page, or they never wrote, the channels their invitation reached them on, else email.
     *
     * @return list<GuestChannel>
     */
    public function noticeChannels(Event $event, Guest $guest): array
    {
        $latest = $this->entityManager->getRepository(InboundMessage::class)->findOneBy(['event' => $event, 'guest' => $guest, 'kind' => InboundKind::Message], ['receivedAt' => 'DESC', 'id' => 'DESC']);
        $channel = $latest?->getChannel()->notice();

        if (null !== $channel) {
            return [$channel];
        }

        $invited = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(<<<'SQL'
            SELECT DISTINCT d.channel
              FROM notification_deliveries d
             WHERE d.type = :type
               AND d.recipient_id = :guest
               AND d.status = :sent
               AND d.source_id IN (SELECT id::text FROM guest_messages WHERE event_id = :event AND kind = :invitation)
            SQL, [
            'type' => GuestMessageNotice::NAME,
            'guest' => $guest->getId()->toRfc4122(),
            'sent' => NotificationDeliveryStatus::Sent->value,
            'event' => $event->getId()->toRfc4122(),
            'invitation' => GuestMessageKind::Invitation->value,
        ]));
        $channels = Vec\filter(GuestChannel::cases(), static fn (GuestChannel $channel): bool => Iter\contains($invited, $channel->value));

        return [] === $channels ? [GuestChannel::Email] : $channels;
    }

    /**
     * The senders on this guest that Soirely did not match by their own address or number alone: matched by hand, or writing from one several guests hold. Each can be moved with Change guest.
     *
     * @param list<InboundMessage> $inbound
     *
     * @return list<array<string, mixed>>
     */
    private function senders(Event $event, Guest $guest, array $inbound, bool $addresses): array
    {
        $byHand = Vec\map(
            $this->entityManager->getRepository(ConversationSender::class)->findBy(['event' => $event, 'guest' => $guest]),
            static fn (ConversationSender $sender): string => $sender->getSender(),
        );
        $latest = [];

        foreach ($inbound as $message) {
            if (InboundChannel::Page !== $message->getChannel()) {
                $latest[$message->getSender()] = $message;
            }
        }

        $senders = [];

        foreach ($latest as $sender => $message) {
            $hand = Iter\contains($byHand, $sender);

            if (!$hand && $message->getSharedBy() < 2) {
                continue;
            }

            $senders[] = [
                'senderId' => $message->getId()->toRfc4122(),
                'channel' => $message->getChannel()->value,
                'matched' => $hand ? 'byHand' : 'shared',
                'sharedBy' => $message->getSharedBy(),
                ...($addresses ? ['address' => $sender] : []),
            ];
        }

        return $senders;
    }

    /** @return array<string, mixed> */
    private function inbound(InboundMessage $message, bool $addresses): array
    {
        return [
            'id' => $message->getId()->toRfc4122(),
            'type' => 'theirs',
            'kind' => $message->getKind()->value,
            'channel' => $message->getChannel()->value,
            ...($addresses && InboundChannel::Page !== $message->getChannel() ? ['from' => $message->getSender()] : []),
            'text' => $message->getBody(),
            'attachmentsDropped' => $message->getAttachmentsDropped(),
            'at' => $message->getReceivedAt()->format(DateTimeInterface::ATOM),
        ];
    }

    /** @return array<string, mixed> */
    private function answer(GuestMessage $answer, bool $addresses): array
    {
        return [
            'id' => $answer->getId()->toRfc4122(),
            'type' => 'answer',
            'text' => $answer->getBody(),
            'sentBy' => $answer->getCreatedByName(),
            'at' => $answer->getCreatedAt()->format(DateTimeInterface::ATOM),
            'deliveries' => $this->guestMessageSerialiser->presentDeliveries($answer, $addresses),
        ];
    }

    /** @return ?array{by: string, at: string} */
    private function done(Event $event, string $key): ?array
    {
        $mark = $this->conversationList->dones($event->getId()->toRfc4122())[$key] ?? null;

        return null === $mark ? null : ['by' => $mark['by'], 'at' => $mark['at']->format(DateTimeInterface::ATOM)];
    }
}
