<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\Conversations\Model\InboundMatch;
use App\Domain\Messaging\Conversations\Model\MatchCandidate;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Enum\InboundChannel;
use App\Enum\MailProviderReport;
use App\Enum\NotificationDeliveryStatus;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;

final readonly class InboundMatcher
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    /** An email names its event by the reply address, so a sender no guest of it holds is Not matched there. */
    public function byAddress(string $eventId, string $address): InboundMatch
    {
        $remembered = $this->connection->fetchOne(<<<'SQL'
            SELECT g.id
              FROM conversation_senders s
              JOIN guests g ON g.id = s.guest_id AND g.event_id = s.event_id AND g.removed_at IS NULL
             WHERE s.event_id = :event AND s.sender = :sender
            SQL, ['event' => $eventId, 'sender' => $address]);

        if (\is_string($remembered)) {
            return new InboundMatch($eventId, $remembered, 0);
        }

        $candidates = $this->addressCandidates($eventId, $address);
        $picked = InboundMatchRule::pick($candidates);

        return new InboundMatch($eventId, $picked?->guestId, Iter\count($candidates));
    }

    public function byNumber(string $number, InboundChannel $channel, ?string $quotedId): ?InboundMatch
    {
        $match = $this->connection->fetchAssociative(<<<'SQL'
            WITH candidates AS (
                SELECT g.id, g.event_id, g.created_at, e.organisation_id
                  FROM guests g
                  JOIN events e ON e.id = g.event_id AND e.deleted_at IS NULL
                 WHERE g.mobile = :number AND g.removed_at IS NULL
            ), deliveries AS (
                SELECT d.id, d.event_id, d.recipient_kind, d.recipient_id, d.status, d.provider_report,
                       d.provider_message_id, COALESCE(d.finished_at, d.created_at) AS sent_at
                  FROM notification_deliveries d
                 WHERE d.event_id IN (SELECT event_id FROM candidates)
                   AND d.address = :number AND d.channel = :channel
            ), sent AS (
                SELECT id, event_id, recipient_kind, recipient_id, sent_at
                  FROM deliveries
                 WHERE status = :sent AND (provider_report IS NULL OR provider_report IN (:delivered, :read))
            ), chosen_event AS (
                SELECT COALESCE(
                    (SELECT event_id FROM deliveries WHERE provider_message_id = :quoted ORDER BY id DESC LIMIT 1),
                    (SELECT event_id FROM sent ORDER BY sent_at DESC, id DESC LIMIT 1),
                    (SELECT event_id FROM candidates
                      WHERE (SELECT COUNT(DISTINCT organisation_id) FROM candidates) = 1
                      ORDER BY created_at DESC, id DESC LIMIT 1)
                ) AS id
            )
            SELECT c.event_id, COALESCE(remembered.id, c.id) AS guest_id, COUNT(*) OVER () AS shared_by
              FROM candidates c
              JOIN chosen_event e ON e.id = c.event_id
              LEFT JOIN conversation_senders s ON s.event_id = e.id AND s.sender = :number
              LEFT JOIN guests remembered ON remembered.id = s.guest_id AND remembered.event_id = e.id AND remembered.removed_at IS NULL
             ORDER BY (SELECT MAX(sent_at) FROM sent
                        WHERE event_id = c.event_id AND recipient_kind = 'guest' AND recipient_id = c.id) DESC NULLS LAST,
                      c.created_at DESC, c.id DESC
             LIMIT 1
            SQL, [
            'number' => $number,
            'channel' => $channel->value,
            'quoted' => $quotedId,
            'sent' => NotificationDeliveryStatus::Sent->value,
            'delivered' => MailProviderReport::Delivered->value,
            'read' => MailProviderReport::Read->value,
        ]);

        if (false === $match) {
            return null;
        }

        $row = Type\shape(['event_id' => Type\string(), 'guest_id' => Type\string(), 'shared_by' => Type\int()])->coerce($match);

        return new InboundMatch($row['event_id'], $row['guest_id'], $row['shared_by']);
    }

    /** @return list<MatchCandidate> */
    private function addressCandidates(string $eventId, string $address): array
    {
        $rows = $this->connection->fetchAllAssociative(<<<'SQL'
            SELECT g.id, g.event_id, g.created_at
              FROM guests g
              JOIN events e ON e.id = g.event_id AND e.deleted_at IS NULL
             WHERE g.removed_at IS NULL AND e.id = :event AND LOWER(TRIM(g.email)) = :sender
            SQL, ['event' => $eventId, 'sender' => $address]);

        if ([] === $rows) {
            return [];
        }

        $rows = Type\vec(Type\shape(['id' => Type\string(), 'event_id' => Type\string(), 'created_at' => Type\string()]))->coerce($rows);
        $messaged = Type\dict(Type\string(), Type\string())->coerce($this->connection->fetchAllKeyValue(<<<'SQL'
            SELECT recipient_id::text, MAX(created_at)::text
              FROM notification_deliveries
             WHERE type = :type AND recipient_kind = 'guest' AND recipient_id IN (:ids) AND LOWER(address) = :sender
             GROUP BY recipient_id
            SQL, ['type' => GuestMessageNotice::NAME, 'ids' => Vec\map($rows, static fn (array $row): string => $row['id']), 'sender' => $address], ['ids' => ArrayParameterType::STRING]));

        return Vec\map($rows, static fn (array $row): MatchCandidate => new MatchCandidate(
            $row['id'],
            $row['event_id'],
            new DateTimeImmutable($row['created_at']),
            isset($messaged[$row['id']]) ? new DateTimeImmutable($messaged[$row['id']]) : null,
        ));
    }
}
