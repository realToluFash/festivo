<?php

declare(strict_types=1);

namespace App\Domain\Staff\Erasure;

use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;

/** Erases who recorded each arrival at an event's door and who added each walk-in (sc-210692), on removed and erased guests too. The arrival, its time and the walk-in mark stay, and so does who added a guest to the list. */
final readonly class DoorAttributionEraser
{
    /** SQL true of an event `e` with any of it still held. */
    public const string LEFT_TO_ERASE = <<<'SQL'
        (e.door_attribution_erased_at IS NULL
            AND EXISTS (SELECT 1 FROM guests d WHERE d.event_id = e.id AND (d.arrived_by_id IS NOT NULL OR (d.walk_in AND d.added_by_id IS NOT NULL))))
        SQL;

    public function __construct(
        private Connection $connection,
    ) {
    }

    /** @param list<string> $eventIds erased inside the caller's transaction, each event locked by it */
    public function wipe(array $eventIds, DateTimeImmutable $at): void
    {
        if ([] === $eventIds) {
            return;
        }

        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE guests
                SET    arrived_by_id = NULL, added_by_id = CASE WHEN walk_in THEN NULL ELSE added_by_id END
                WHERE  event_id IN (:events) AND (arrived_by_id IS NOT NULL OR (walk_in AND added_by_id IS NOT NULL))
                SQL,
            ['events' => $eventIds],
            ['events' => ArrayParameterType::STRING],
        );
        $this->connection->executeStatement(
            'UPDATE events SET door_attribution_erased_at = :at WHERE id IN (:events)',
            ['events' => $eventIds, 'at' => $at],
            ['events' => ArrayParameterType::STRING, 'at' => Types::DATETIME_IMMUTABLE],
        );
    }
}
