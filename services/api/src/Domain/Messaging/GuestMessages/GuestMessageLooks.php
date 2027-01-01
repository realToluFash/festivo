<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Entity\Guest;
use App\Enum\RealtimeTopic;
use App\Realtime\RealtimePublisher;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Dict;
use Psl\Type;
use Psr\Clock\ClockInterface;

final readonly class GuestMessageLooks
{
    public function __construct(
        private Connection $connection,
        private GuestPageMessages $pageMessages,
        private GuestMessagesChanged $messagesChanged,
        private RealtimePublisher $realtime,
        private ClockInterface $clock,
    ) {
    }

    /** @param list<string> $shown */
    public function record(Guest $guest, array $shown): void
    {
        $allowed = Dict\flip($shown);
        $entries = $this->pageMessages->messagesFor($guest);
        $ids = [];
        foreach ($entries as $message) {
            $id = $message->getId()->toRfc4122();
            if (isset($allowed[$id])) {
                $ids[] = $id;
            }
        }

        if ([] === $ids) {
            return;
        }

        $inserted = $this->connection->executeStatement(<<<'SQL'
            INSERT INTO guest_message_looks (message_id, guest_id, seen_at)
            SELECT id, :guest, :seen_at FROM guest_messages WHERE id IN (:ids)
            ON CONFLICT (message_id, guest_id) DO NOTHING
            SQL, [
            'guest' => $guest->getId()->toRfc4122(),
            'seen_at' => $this->clock->now(),
            'ids' => $ids,
        ], ['seen_at' => Types::DATETIME_IMMUTABLE, 'ids' => ArrayParameterType::STRING]);

        if (0 < $inserted) {
            $eventId = $guest->getEvent()->getId()->toRfc4122();
            $this->messagesChanged->onEvent($eventId);
            $this->realtime->publish(RealtimeTopic::EventReplies, $eventId, []);
        }
    }

    /**
     * @param list<string> $ids
     *
     * @return array<string, array<string, string>> by message, then by guest
     */
    public function on(array $ids): array
    {
        if ([] === $ids) {
            return [];
        }

        $looks = Type\vec(Type\shape([
            'message_id' => Type\string(),
            'guest_id' => Type\string(),
            'seen_at' => Type\string(),
        ]))->coerce($this->connection->fetchAllAssociative(
            'SELECT message_id, guest_id, seen_at FROM guest_message_looks WHERE message_id IN (:ids)',
            ['ids' => $ids],
            ['ids' => ArrayParameterType::STRING],
        ));
        $byMessage = [];

        foreach ($looks as $look) {
            $at = GuestMessageSerialiser::moment($look['seen_at']);
            if (null !== $at) {
                $byMessage[$look['message_id']][$look['guest_id']] = $at;
            }
        }

        return $byMessage;
    }
}
