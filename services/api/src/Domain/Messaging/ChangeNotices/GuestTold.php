<?php

declare(strict_types=1);

namespace App\Domain\Messaging\ChangeNotices;

use App\Entity\Event;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Dict;
use Psl\Json;
use Psl\Type;
use Psr\Clock\ClockInterface;

/**
 * What each invited guest was last told (sc-4330). A guest with no row was told the event as it is now: a row is written, just before a change, for each invited guest who had none, and taken away once they are told.
 */
final readonly class GuestTold
{
    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /** Call inside the change's own transaction, with the event as it was before it. */
    public function freeze(Event $event, ToldDetails $before): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO guest_told (guest_id, event_id, details, told_at)
                SELECT id, event_id, :details, :now FROM guests
                WHERE event_id = :event AND invited_at IS NOT NULL AND removed_at IS NULL
                ON CONFLICT (guest_id) DO NOTHING
                SQL,
            ['details' => Json\encode($before->toArray()), 'now' => $this->clock->now(), 'event' => $event->getId()->toRfc4122()],
            ['now' => Types::DATETIME_IMMUTABLE],
        );

        foreach (ChangeLine::between($before, ToldDetails::of($event)) as $line) {
            $this->connection->executeStatement(
                <<<'SQL'
                    INSERT INTO event_change_notice_order (event_id, kind)
                    VALUES (:event, :kind)
                    ON CONFLICT (event_id, kind) DO UPDATE SET position = EXCLUDED.position
                    SQL,
                ['event' => $event->getId()->toRfc4122(), 'kind' => $line->positionKind()],
            );
        }
    }

    /** @return array<string, int> */
    public function positions(string $eventId): array
    {
        return Type\dict(Type\string(), Type\int())->coerce($this->connection->fetchAllKeyValue(
            'SELECT kind, position FROM event_change_notice_order WHERE event_id = :event',
            ['event' => $eventId],
        ));
    }

    /** @return array<string, ToldDetails> by guest, only those whose differs from the event as it is */
    public function of(string $eventId): array
    {
        return Dict\pull(
            $this->connection->fetchAllAssociative('SELECT guest_id, details FROM guest_told WHERE event_id = :event', ['event' => $eventId]),
            static fn (array $row): ToldDetails => ToldDetails::fromArray(Json\typed(Type\string()->coerce($row['details']), Type\dict(Type\string(), Type\mixed()))),
            static fn (array $row): string => Type\string()->coerce($row['guest_id']),
        );
    }

    /** @param list<string> $guestIds */
    public function toldKind(Event $event, array $guestIds, string $kind): void
    {
        $current = ToldDetails::of($event)->toArray();
        $fields = match ($kind) {
            ChangeLine::DATE => ['firstDay', 'lastDay'],
            ChangeLine::START_TIME => ['startTime'],
            ChangeLine::VENUE => ['venueName', 'venueAddress'],
            default => ['state'],
        };
        $eventId = $event->getId()->toRfc4122();
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE guest_told SET details = details || CAST(:told AS jsonb)
                WHERE event_id = :event AND guest_id IN (:guests)
                SQL,
            ['told' => Json\encode(Dict\select_keys($current, $fields)), 'event' => $eventId, 'guests' => $guestIds],
            ['guests' => ArrayParameterType::STRING],
        );
        $this->connection->executeStatement(
            'DELETE FROM guest_told WHERE event_id = :event AND guest_id IN (:guests) AND details = CAST(:current AS jsonb)',
            ['event' => $eventId, 'guests' => $guestIds, 'current' => Json\encode($current)],
            ['guests' => ArrayParameterType::STRING],
        );
    }

    public function dismissed(string $eventId): ?ToldDetails
    {
        $details = $this->connection->fetchOne('SELECT details FROM event_untold_dismissals WHERE event_id = :event', ['event' => $eventId]);

        return false === $details ? null : ToldDetails::fromArray(Json\typed(Type\string()->coerce($details), Type\dict(Type\string(), Type\mixed())));
    }

    /** Dismiss keeps what the banner showed as it was, so only a later change brings it back. */
    public function dismiss(string $eventId, ToldDetails $current): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
                INSERT INTO event_untold_dismissals (event_id, details, dismissed_at) VALUES (:event, :details, :now)
                ON CONFLICT (event_id) DO UPDATE SET details = EXCLUDED.details, dismissed_at = EXCLUDED.dismissed_at
                SQL,
            ['event' => $eventId, 'details' => Json\encode($current->toArray()), 'now' => $this->clock->now()],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
    }
}
