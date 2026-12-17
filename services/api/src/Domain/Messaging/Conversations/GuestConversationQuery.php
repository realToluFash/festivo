<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Enum\GuestMessageKind;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Type;

final readonly class GuestConversationQuery
{
    private const string CONVERSATIONS = <<<'SQL'
        WITH answers AS NOT MATERIALIZED (
            SELECT (chosen_guest_ids->>0)::uuid AS guest_id, body, created_at, id
            FROM guest_messages
            WHERE event_id = :event AND kind = :answer
        ), guest_conversations AS (
            SELECT g.id, g.full_name, g.email, g.mobile,
                   (SELECT MAX(a.created_at) FROM answers a WHERE a.guest_id = g.id)::text AS answered_at,
                   d.done_at::text AS done_at, d.done_by_name
            FROM guests g
            LEFT JOIN conversation_dones d ON d.event_id = :event AND d.conversation = 'guest:' || g.id::text
            WHERE g.event_id = :event AND g.removed_at IS NULL
        )
        SQL;

    private const string LATEST_WORDS = '(SELECT MAX(i.received_at) FROM inbound_messages i WHERE i.guest_id = g.id AND i.event_id = :event AND i.kind = :words)::text';

    public function __construct(
        private Connection $connection,
    ) {
    }

    /** @return list<array{guest_id: string, full_name: ?string, email: ?string, mobile: ?string, wrote_at: ?string, answered_at: ?string, done_at: ?string, done_by_name: ?string, channel: ?string, line: ?string, last_at: string, kind: ?string}> */
    public function forList(string $eventId): array
    {
        return Type\vec(Type\shape([
            'guest_id' => Type\string(),
            'full_name' => Type\nullable(Type\string()),
            'email' => Type\nullable(Type\string()),
            'mobile' => Type\nullable(Type\string()),
            'wrote_at' => Type\nullable(Type\string()),
            'answered_at' => Type\nullable(Type\string()),
            'done_at' => Type\nullable(Type\string()),
            'done_by_name' => Type\nullable(Type\string()),
            'channel' => Type\nullable(Type\string()),
            'line' => Type\nullable(Type\string()),
            'last_at' => Type\string(),
            'kind' => Type\nullable(Type\string()),
        ]))->coerce($this->connection->fetchAllAssociative(self::CONVERSATIONS . <<<'SQL'
            , people AS (
                SELECT guest_id FROM inbound_messages WHERE event_id = :event AND guest_id IS NOT NULL AND kind <> :silent
                UNION
                SELECT guest_id FROM answers
            )
            SELECT g.id::text AS guest_id, g.full_name, g.email, g.mobile,
            SQL . self::LATEST_WORDS . <<<'SQL'
                    AS wrote_at,
                   g.answered_at, g.done_at, g.done_by_name, latest.channel, latest.line, latest.at::text AS last_at, latest.kind
            FROM people p
            JOIN guest_conversations g ON g.id = p.guest_id
            CROSS JOIN LATERAL (
                SELECT * FROM (
                    SELECT i.channel, i.body AS line, i.received_at AS at, i.id::text AS id, i.kind
                    FROM inbound_messages i
                    WHERE i.guest_id = g.id AND i.event_id = :event AND i.kind <> :silent
                    UNION ALL
                    SELECT 'page', a.body, a.created_at, a.id::text, NULL
                    FROM answers a
                    WHERE a.guest_id = g.id
                ) items
                ORDER BY at DESC, id DESC
                LIMIT 1
            ) latest
            SQL, ['event' => $eventId, 'answer' => GuestMessageKind::Answer->value, 'words' => InboundKind::Message->value, 'silent' => InboundKind::TapSilent->value]));
    }

    /** @return ?array{wrote_at: ?string, done_at: ?string, done_by_name: ?string} */
    public function markedGuest(string $eventId, string $guestId): ?array
    {
        $row = $this->connection->fetchAssociative('SELECT ' . self::LATEST_WORDS . <<<'SQL'
                 AS wrote_at, d.done_at::text AS done_at, d.done_by_name
                 FROM conversation_dones d
                 JOIN guests g ON g.id = :guest AND g.event_id = d.event_id
                WHERE d.event_id = :event AND d.conversation = :conversation
            SQL, ['event' => $eventId, 'guest' => $guestId, 'conversation' => 'guest:' . $guestId, 'words' => InboundKind::Message->value]);

        return false === $row ? null : Type\shape([
            'wrote_at' => Type\nullable(Type\string()),
            'done_at' => Type\nullable(Type\string()),
            'done_by_name' => Type\nullable(Type\string()),
        ])->coerce($row);
    }

    /** @return list<array{name: string, wrote_at: string, answered_at: ?string, done_at: ?string}> */
    public function withPageMessagesSince(string $eventId, ?DateTimeImmutable $since): array
    {
        return Type\vec(Type\shape([
            'name' => Type\string(),
            'wrote_at' => Type\string(),
            'answered_at' => Type\nullable(Type\string()),
            'done_at' => Type\nullable(Type\string()),
        ]))->coerce($this->connection->fetchAllAssociative(
            self::CONVERSATIONS . <<<'SQL'
                , latest_page AS (
                    SELECT guest_id, MAX(received_at) AS wrote_at
                    FROM inbound_messages
                    WHERE event_id = :event AND channel = :page AND kind = :words
                      AND (CAST(:since AS TIMESTAMP) IS NULL OR received_at >= :since)
                    GROUP BY guest_id
                )
                SELECT COALESCE(g.full_name, '') AS name, p.wrote_at::text AS wrote_at, g.answered_at, g.done_at
                FROM latest_page p
                JOIN guest_conversations g ON g.id = p.guest_id
                ORDER BY p.wrote_at DESC, g.id
                SQL,
            ['event' => $eventId, 'since' => $since, 'page' => InboundChannel::Page->value, 'words' => InboundKind::Message->value, 'answer' => GuestMessageKind::Answer->value],
            ['since' => Types::DATETIME_IMMUTABLE],
        ));
    }
}
