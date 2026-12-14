<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\Conversations\Model\InboundMatch;
use App\Domain\Messaging\Conversations\Model\MatchCandidate;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;

/** Finds the guest a message to the hosts came from (sc-3976): a sender a member matched comes first, then the guests whose record holds the address or number. */
final readonly class InboundMatcher
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    /** An email names its event by the reply address, so a sender no guest of it holds is Not matched there. */
    public function byAddress(string $eventId, string $address): InboundMatch
    {
        $remembered = $this->connection->fetchOne('SELECT guest_id FROM conversation_senders WHERE event_id = :event AND sender = :sender', ['event' => $eventId, 'sender' => $address]);

        if (\is_string($remembered)) {
            return new InboundMatch($eventId, $remembered, 0);
        }

        $candidates = $this->candidates('e.id = :event AND LOWER(TRIM(g.email)) = :sender', ['event' => $eventId, 'sender' => $address]);
        $picked = InboundMatchRule::pick($candidates);

        return new InboundMatch($eventId, $picked?->guestId, Iter\count($candidates));
    }

    /** A text or WhatsApp message carries no event: it goes to a guest whose record holds the number, on that guest's event, or nowhere. */
    public function byNumber(string $number): ?InboundMatch
    {
        $remembered = $this->connection->fetchAssociative(<<<'SQL'
            SELECT s.guest_id, s.event_id
              FROM conversation_senders s
              JOIN events e ON e.id = s.event_id AND e.deleted_at IS NULL
             WHERE s.sender = :sender
             ORDER BY s.matched_at DESC
             LIMIT 1
            SQL, ['sender' => $number]);

        if (false !== $remembered) {
            $row = Type\shape(['guest_id' => Type\string(), 'event_id' => Type\string()])->coerce($remembered);

            return new InboundMatch($row['event_id'], $row['guest_id'], 0);
        }

        $candidates = $this->candidates('g.mobile = :sender', ['sender' => $number]);
        $picked = InboundMatchRule::pick($candidates);

        if (null === $picked) {
            return null;
        }

        $sameEvent = Vec\filter($candidates, static fn (MatchCandidate $candidate): bool => $candidate->eventId === $picked->eventId);

        return new InboundMatch($picked->eventId, $picked->guestId, Iter\count($sameEvent));
    }

    /**
     * @param array<string, string> $parameters
     *
     * @return list<MatchCandidate>
     */
    private function candidates(string $where, array $parameters): array
    {
        $rows = $this->connection->fetchAllAssociative(<<<SQL
            SELECT g.id, g.event_id, g.created_at
              FROM guests g
              JOIN events e ON e.id = g.event_id AND e.deleted_at IS NULL
             WHERE g.removed_at IS NULL AND {$where}
            SQL, $parameters);

        if ([] === $rows) {
            return [];
        }

        $rows = Type\vec(Type\shape(['id' => Type\string(), 'event_id' => Type\string(), 'created_at' => Type\string()]))->coerce($rows);
        $messaged = Type\dict(Type\string(), Type\string())->coerce($this->connection->fetchAllKeyValue(<<<'SQL'
            SELECT recipient_id::text, MAX(created_at)::text
              FROM notification_deliveries
             WHERE type = :type AND recipient_kind = 'guest' AND recipient_id IN (:ids) AND LOWER(address) = :sender
             GROUP BY recipient_id
            SQL, ['type' => GuestMessageNotice::NAME, 'ids' => Vec\map($rows, static fn (array $row): string => $row['id']), 'sender' => $parameters['sender']], ['ids' => ArrayParameterType::STRING]));

        return Vec\map($rows, static fn (array $row): MatchCandidate => new MatchCandidate(
            $row['id'],
            $row['event_id'],
            new DateTimeImmutable($row['created_at']),
            isset($messaged[$row['id']]) ? new DateTimeImmutable($messaged[$row['id']]) : null,
        ));
    }
}
