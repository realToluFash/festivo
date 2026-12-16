<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\GuestMessages\GuestMessageLooks;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\GuestMessages\GuestMessageSerialiser;
use App\Domain\Messaging\GuestMessages\GuestPageMessages;
use App\Domain\Messaging\GuestMessages\GuestPageWriting;
use App\Domain\Messaging\WhatsApp\WhatsAppTapNotice;
use App\Entity\ConversationSender;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\InboundMessage;
use App\Entity\User;
use App\Enum\GuestChannel;
use App\Enum\GuestMessageKind;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use App\Enum\NotificationDeliveryStatus;
use App\Locale\GuestLanguage;
use App\Repository\GuestMessageRepository;
use App\Repository\InboundMessageRepository;
use DateTimeInterface;
use Doctrine\DBAL\Connection;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** One guest's or one sender's conversation (sc-3976): what they wrote, on which channel and when, and the hosts' answers with who sent them and each notice's delivery. */
final readonly class ConversationReader
{
    public function __construct(
        private EntityManagerInterface $entityManager,
        private Connection $connection,
        private InboundMessageRepository $inboundMessageRepository,
        private GuestMessageRepository $guestMessageRepository,
        private GuestMessageSerialiser $guestMessageSerialiser,
        private ConversationList $conversationList,
        private GuestMessageLooks $guestMessageLooks,
        private GuestPageMessages $guestPageMessages,
    ) {
    }

    /** @return array<string, mixed> */
    public function guest(Event $event, Guest $guest, bool $addresses, User $reader): array
    {
        $inbound = Vec\filter(
            $this->inboundMessageRepository->findBy(['event' => $event, 'guest' => $guest], ['receivedAt' => 'ASC', 'id' => 'ASC']),
            static fn (InboundMessage $message): bool => InboundKind::TapSilent !== $message->getKind(),
        );
        $sent = $this->guestMessageRepository->sentTo($guest, GuestMessageNotice::NAME);
        $pageIds = Vec\map($this->guestPageMessages->onPage($guest, $sent), static fn (GuestMessage $message): string => $message->getId()->toRfc4122());
        $onPage = Dict\flip($pageIds);
        $seen = $this->guestMessageLooks->on($pageIds);
        $items = Vec\sort_by(
            [
                ...Vec\map($inbound, fn (InboundMessage $message): array => $this->inbound($message, $addresses)),
                ...Vec\map($sent, fn (GuestMessage $message): array => $this->outbound($message, $guest, $addresses, $onPage, $seen)),
            ],
            static fn (array $item): string => Type\string()->coerce($item['at']),
        );
        $key = 'guest:' . $guest->getId()->toRfc4122();

        return [
            'key' => $key,
            'kind' => 'guest',
            'guestId' => $guest->getId()->toRfc4122(),
            'name' => $guest->getFullName(),
            'pageWritingStop' => GuestPageWriting::stopOf($guest, $reader),
            'language' => GuestLanguage::forMessage($guest),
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

    /** @return list<GuestChannel> */
    public function noticeChannels(Event $event, Guest $guest): array
    {
        $latest = $this->inboundMessageRepository->latestQuestion($event, $guest->getId());
        $channel = $latest?->getChannel()->notice();

        if (null !== $channel) {
            return [$channel];
        }

        if (null === $guest->getEmail() && null === $guest->getMobile()) {
            return [];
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

        return null === $latest && [] === $channels ? [GuestChannel::Email] : $channels;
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
            if (InboundChannel::Page !== $message->getChannel() && !$message->getKind()->isWhatsAppAnswer()) {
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
        if ($message->getKind()->isWhatsAppAnswer()) {
            $id = $message->getId()->toRfc4122();
            $payload = $this->connection->fetchAssociative(
                "SELECT payload::jsonb->>'text' AS text, payload::jsonb->>'locale' AS locale, payload::jsonb->>'stoppedAt' AS stopped_at FROM scheduled_notifications WHERE type = :type AND source_id = :source",
                ['type' => WhatsAppTapNotice::NAME, 'source' => $id],
            );
            $receipt = $this->guestMessageSerialiser->deliveries(WhatsAppTapNotice::NAME, $id, false, NotificationDeliveryStatus::cases())[0] ?? null;

            return [
                'id' => $id,
                'type' => 'whatsappTap',
                'answer' => $message->getBody(),
                'recorded' => InboundKind::TapReply === $message->getKind(),
                'at' => $message->getReceivedAt()->format(DateTimeInterface::ATOM),
                'text' => false === $payload ? '' : $payload['text'],
                'language' => false === $payload ? null : $payload['locale'],
                'receipt' => $receipt,
                'stoppedAt' => false === $payload ? null : $payload['stopped_at'],
            ];
        }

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

    /**
     * @param array<string, int>                   $onPage
     * @param array<string, array<string, string>> $seen
     *
     * @return array<string, mixed>
     */
    private function outbound(GuestMessage $message, Guest $guest, bool $addresses, array $onPage, array $seen): array
    {
        $reply = GuestMessageKind::Answer === $message->getKind();
        $title = $message->getSubject() ?? Iter\first(Str\split($message->getBody(), "\n")) ?? '';
        $id = $message->getId()->toRfc4122();

        return [
            'id' => $id,
            'type' => 'answer',
            ...($reply ? [] : ['notice' => $message->getKind()->value]),
            'text' => $reply ? $message->getBody() : $title,
            'sentBy' => $message->getCreatedByName(),
            'at' => ($message->getWentAt() ?? $message->getCreatedAt())->format(DateTimeInterface::ATOM),
            ...(isset($onPage[$id]) ? ['pageSeenAt' => $seen[$id][$guest->getId()->toRfc4122()] ?? null] : []),
            'deliveries' => Vec\filter(
                $this->guestMessageSerialiser->presentDeliveries($message, $addresses),
                static fn (array $delivery): bool => $guest->getId()->toRfc4122() === $delivery['guestId'],
            ),
        ];
    }

    /** @return ?array{by: string, at: string} */
    private function done(Event $event, string $key): ?array
    {
        $mark = $this->conversationList->dones($event->getId()->toRfc4122())[$key] ?? null;

        return null === $mark ? null : ['by' => $mark['by'], 'at' => $mark['at']->format(DateTimeInterface::ATOM)];
    }
}
