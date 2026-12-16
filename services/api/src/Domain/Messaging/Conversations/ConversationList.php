<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Conversations;

use App\Domain\Messaging\GuestMessages\GuestMessageSerialiser;
use App\Entity\Event;
use App\Enum\GuestMessageKind;
use App\Enum\InboundKind;
use App\Repository\GuestMessageRepository;
use DateTimeImmutable;
use DateTimeInterface;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Iter;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** Messages as one list (sc-3976): guests who wrote or were answered, senders no guest matches, and messages to many, each with its section. */
final readonly class ConversationList
{
    public function __construct(
        private Connection $connection,
        private GuestMessageRepository $guestMessageRepository,
        private GuestMessageSerialiser $guestMessageSerialiser,
    ) {
    }

    /** @return array{conversations: list<array<string, mixed>>, waiting: int, notMatched: int} */
    public function of(Event $event, bool $addresses): array
    {
        $eventId = $event->getId()->toRfc4122();
        $people = [...$this->guests($eventId, $addresses), ...$this->senders($eventId, $addresses)];
        $messages = $this->messages($event);
        $needing = static fn (string $kind): int => Iter\count(Vec\filter($people, static fn (array $row): bool => $kind === $row['kind'] && ConversationSection::NeedsYou->value === $row['section']));

        return [
            'conversations' => [...$people, ...$messages],
            'waiting' => $needing('guest'),
            'notMatched' => $needing('sender'),
        ];
    }

    /** @return array{waiting: int, notMatched: int} the Messages count, without reading the messages to many */
    public function counts(Event $event): array
    {
        $eventId = $event->getId()->toRfc4122();
        $people = [...$this->guests($eventId, false), ...$this->senders($eventId, false)];
        $needing = static fn (string $kind): int => Iter\count(Vec\filter($people, static fn (array $row): bool => $kind === $row['kind'] && ConversationSection::NeedsYou->value === $row['section']));

        return ['waiting' => $needing('guest'), 'notMatched' => $needing('sender')];
    }

    /** @return array<string, array{by: string, at: DateTimeImmutable}> */
    public function dones(string $eventId): array
    {
        $rows = Type\vec(Type\shape(['conversation' => Type\string(), 'done_by_name' => Type\string(), 'done_at' => Type\string()]))->coerce(
            $this->connection->fetchAllAssociative('SELECT conversation, done_by_name, done_at FROM conversation_dones WHERE event_id = :event', ['event' => $eventId]),
        );

        return Dict\pull($rows, static fn (array $row): array => ['by' => $row['done_by_name'], 'at' => new DateTimeImmutable($row['done_at'])], static fn (array $row): string => $row['conversation']);
    }

    /** @return list<array<string, mixed>> */
    private function guests(string $eventId, bool $addresses): array
    {
        $done = $this->dones($eventId);
        $rows = Type\vec(Type\shape([
            'guest_id' => Type\string(),
            'full_name' => Type\nullable(Type\string()),
            'email' => Type\nullable(Type\string()),
            'mobile' => Type\nullable(Type\string()),
            'wrote_at' => Type\nullable(Type\string()),
            'answered_at' => Type\nullable(Type\string()),
            'channel' => Type\nullable(Type\string()),
            'line' => Type\nullable(Type\string()),
            'last_at' => Type\string(),
            'kind' => Type\nullable(Type\string()),
        ]))->coerce($this->connection->fetchAllAssociative(<<<'SQL'
            WITH people AS (
                SELECT guest_id FROM inbound_messages WHERE event_id = :event AND guest_id IS NOT NULL AND kind <> :silent
                UNION
                SELECT (chosen_guest_ids->>0)::uuid FROM guest_messages WHERE event_id = :event AND kind = :answer
            )
            SELECT g.id::text AS guest_id, g.full_name, g.email, g.mobile,
                   (SELECT MAX(i.received_at) FROM inbound_messages i WHERE i.guest_id = g.id AND i.event_id = :event AND i.kind = :words)::text AS wrote_at,
                   (SELECT MAX(m.created_at) FROM guest_messages m WHERE m.event_id = :event AND m.kind = :answer AND m.chosen_guest_ids->>0 = g.id::text)::text AS answered_at,
                   latest.channel, latest.line, latest.at::text AS last_at, latest.kind
              FROM people p
              JOIN guests g ON g.id = p.guest_id AND g.removed_at IS NULL
              CROSS JOIN LATERAL (
                  SELECT * FROM (
                      SELECT i.channel, i.body AS line, i.received_at AS at, i.id::text AS id, i.kind
                        FROM inbound_messages i
                       WHERE i.guest_id = g.id AND i.event_id = :event AND i.kind <> :silent
                      UNION ALL
                      SELECT 'page', m.body, m.created_at, m.id::text, NULL
                        FROM guest_messages m
                       WHERE m.event_id = :event AND m.kind = :answer AND m.chosen_guest_ids->>0 = g.id::text
                  ) items
                  ORDER BY at DESC, id DESC
                  LIMIT 1
              ) latest
            SQL, ['event' => $eventId, 'answer' => GuestMessageKind::Answer->value, 'words' => InboundKind::Message->value, 'silent' => InboundKind::TapSilent->value]));

        return Vec\map($rows, static function (array $row) use ($done, $addresses): array {
            $kind = InboundKind::tryFrom($row['kind'] ?? '');
            $tap = true === $kind?->isWhatsAppAnswer();
            $key = 'guest:' . $row['guest_id'];
            $mark = $done[$key] ?? null;
            $wroteAt = null === $row['wrote_at'] ? null : new DateTimeImmutable($row['wrote_at']);
            $section = ConversationSection::ofPerson($wroteAt, null === $row['answered_at'] ? null : new DateTimeImmutable($row['answered_at']), $mark['at'] ?? null);

            return [
                'key' => $key,
                'kind' => 'guest',
                'guestId' => $row['guest_id'],
                'name' => $row['full_name'],
                ...($addresses ? ['address' => $row['email'] ?? $row['mobile']] : []),
                'channel' => $row['channel'],
                'firstLine' => self::firstLine($row['line'] ?? ''),
                ...$tap ? ['tap' => ['answer' => $row['line'], 'recorded' => InboundKind::TapReply === $kind]] : [],
                'at' => self::atom(!$tap && null !== $wroteAt && ConversationSection::NeedsYou === $section ? $wroteAt : new DateTimeImmutable($row['last_at'])),
                'section' => $section->value,
                'tag' => null,
                'done' => self::done(ConversationSection::Done === $section && null !== $mark && null !== $wroteAt && $mark['at'] >= $wroteAt ? $mark : null),
            ];
        });
    }

    /** @return list<array<string, mixed>> */
    private function senders(string $eventId, bool $addresses): array
    {
        $done = $this->dones($eventId);
        $rows = Type\vec(Type\shape([
            'first_id' => Type\string(),
            'sender' => Type\string(),
            'channel' => Type\string(),
            'line' => Type\string(),
            'wrote_at' => Type\string(),
        ]))->coerce($this->connection->fetchAllAssociative(<<<'SQL'
            SELECT DISTINCT ON (i.sender)
                   (SELECT f.id::text FROM inbound_messages f WHERE f.event_id = i.event_id AND f.guest_id IS NULL AND f.sender = i.sender ORDER BY f.received_at, f.id LIMIT 1) AS first_id,
                   i.sender, i.channel, i.body AS line, i.received_at::text AS wrote_at
              FROM inbound_messages i
             WHERE i.event_id = :event AND i.guest_id IS NULL
             ORDER BY i.sender, i.received_at DESC, i.id DESC
            SQL, ['event' => $eventId]));

        return Vec\map($rows, static function (array $row) use ($done, $addresses): array {
            $key = 'sender:' . $row['first_id'];
            $wroteAt = new DateTimeImmutable($row['wrote_at']);
            $mark = $done[$key] ?? null;
            $section = ConversationSection::ofPerson($wroteAt, null, $mark['at'] ?? null);

            return [
                'key' => $key,
                'kind' => 'sender',
                'senderId' => $row['first_id'],
                ...($addresses ? ['address' => $row['sender']] : []),
                'channel' => $row['channel'],
                'firstLine' => self::firstLine($row['line']),
                'at' => self::atom($wroteAt),
                'section' => $section->value,
                'tag' => 'notMatched',
                'done' => self::done(ConversationSection::Done === $section ? $mark : null),
            ];
        });
    }

    /** @return list<array<string, mixed>> each conversation of messages to many once, at its latest message */
    private function messages(Event $event): array
    {
        $done = $this->dones($event->getId()->toRfc4122());
        $latest = [];

        foreach ($this->guestMessageSerialiser->list($this->guestMessageRepository->findOn($event)) as $row) {
            $root = Type\nullable(Type\string())->coerce($row['follows'] ?? null) ?? Type\string()->coerce($row['id']);
            $latest[$root] ??= $row;
        }

        return Vec\values(Dict\map_with_key($latest, static function (string $root, array $row) use ($done): array {
            $key = 'message:' . $root;
            $mark = $done[$key] ?? null;
            $state = Type\string()->coerce($row['state']);
            $notReached = Type\int()->coerce($row['deliveries']) - Type\int()->coerce($row['reached']);
            $section = ConversationSection::ofMessage($state, Type\bool()->coerce($row['sending']), GuestMessageKind::Invitation->value === $row['kind'], $notReached, null !== $mark);

            return [
                'key' => $key,
                'kind' => 'message',
                'messageId' => $row['id'],
                'at' => $row['sentAt'],
                'section' => $section->value,
                'tag' => match (true) {
                    ConversationSection::NeedsYou === $section => 'notReached',
                    GuestMessageSerialiser::CANCELLED === $state => 'cancelled',
                    default => null,
                },
                'notReached' => ConversationSection::NeedsYou === $section ? $notReached : null,
                'done' => self::done(null === $mark ? null : $mark),
            ];
        }));
    }

    private static function firstLine(string $body): string
    {
        return Iter\first(Vec\filter(Vec\map(Str\split($body, "\n"), Str\trim(...)), static fn (string $line): bool => '' !== $line)) ?? '';
    }

    /** @param ?array{by: string, at: DateTimeImmutable} $mark */
    private static function done(?array $mark): ?array
    {
        return null === $mark ? null : ['by' => $mark['by'], 'at' => self::atom($mark['at'])];
    }

    private static function atom(DateTimeImmutable $at): string
    {
        return $at->format(DateTimeInterface::ATOM);
    }
}
