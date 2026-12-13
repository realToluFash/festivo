<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\User;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/** Mark as told in person and its Undo (sc-3966): the guest counts as reached for this message, attributed to whoever marked them. */
final readonly class GuestMessageTolds
{
    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
        private GuestMessagesChanged $guestMessagesChanged,
    ) {
    }

    /** A second mark keeps the first: the person was already told. */
    public function mark(GuestMessage $message, Guest $guest, User $user): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO guest_message_tolds (id, message_id, guest_id, marked_by_id, marked_by_name, marked_at)
                VALUES (:id, :messageId, :guest, :user, :name, :at)
                ON CONFLICT (message_id, guest_id) DO NOTHING
                SQL,
            [
                'id' => Uuid::v7()->toRfc4122(),
                'messageId' => $message->getId()->toRfc4122(),
                'guest' => $guest->getId()->toRfc4122(),
                'user' => $user->getId()->toRfc4122(),
                'name' => $user->getName(),
                'at' => $this->clock->now()->format('Y-m-d H:i:s'),
            ],
        );
        $this->guestMessagesChanged->onEvent($message->getEvent()->getId()->toRfc4122());
    }

    public function undo(GuestMessage $message, Guest $guest): void
    {
        $this->connection->executeStatement(
            'DELETE FROM guest_message_tolds WHERE message_id = :messageId AND guest_id = :guest',
            ['messageId' => $message->getId()->toRfc4122(), 'guest' => $guest->getId()->toRfc4122()],
        );
        $this->guestMessagesChanged->onEvent($message->getEvent()->getId()->toRfc4122());
    }

    /** @return array<string, array{by: string, at: string}> by guest id */
    public function on(string $messageId): array
    {
        $rows = Type\vec(Type\shape(['guest_id' => Type\string(), 'marked_by_name' => Type\string(), 'marked_at' => Type\string()]))->coerce($this->connection->fetchAllAssociative(
            'SELECT guest_id, marked_by_name, marked_at FROM guest_message_tolds WHERE message_id = :messageId',
            ['messageId' => $messageId],
        ));

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [
            $row['guest_id'],
            ['by' => $row['marked_by_name'], 'at' => GuestMessageSerialiser::moment($row['marked_at']) ?? $row['marked_at']],
        ]));
    }

    /**
     * @param list<string> $messageIds
     *
     * @return array<string, list<string>> each message's told guests by message id
     */
    public function guestsOn(array $messageIds): array
    {
        if ([] === $messageIds) {
            return [];
        }

        $rows = Type\vec(Type\shape(['message_id' => Type\string(), 'guest_id' => Type\string()]))->coerce($this->connection->fetchAllAssociative(
            'SELECT message_id, guest_id FROM guest_message_tolds WHERE message_id IN (:ids)',
            ['ids' => $messageIds],
            ['ids' => ArrayParameterType::STRING],
        ));
        $told = [];

        foreach ($rows as $row) {
            $told[$row['message_id']][] = $row['guest_id'];
        }

        return $told;
    }
}
