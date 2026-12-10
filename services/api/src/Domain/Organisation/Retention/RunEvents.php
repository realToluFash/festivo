<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Retention;

use App\Domain\Organisation\Retention\Model\RunEvent;
use App\Entity\GuestDataRetention;
use App\Entity\Organisation;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Type;
use Psl\Vec;

/** Which events a run takes (sc-30194): those whose end plus the period is at or before its instant, less any held back, and only while a guest of theirs is still to erase. A deleted one is left to its purge. */
final readonly class RunEvents
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    /** @return list<RunEvent> */
    public function of(Organisation $organisation, int $periodDays, DateTimeImmutable $runAt): array
    {
        return $this->events(
            'e.organisation_id = :organisation AND e.closes_at <= :cutoff AND NOT EXISTS (SELECT 1 FROM guest_data_holds h WHERE h.event_id = e.id)',
            ['organisation' => $organisation->getId()->toRfc4122(), 'cutoff' => $runAt->sub(new DateInterval('P' . $periodDays . 'D'))],
            ['cutoff' => Types::DATETIME_IMMUTABLE],
        );
    }

    /**
     * @param list<string> $ids
     *
     * @return list<RunEvent>
     */
    public function named(array $ids): array
    {
        return [] === $ids ? [] : $this->events(
            'e.id IN (:ids) AND NOT EXISTS (SELECT 1 FROM guest_data_holds h WHERE h.event_id = e.id)',
            ['ids' => $ids],
            ['ids' => ArrayParameterType::STRING],
        );
    }

    /** @return list<string> the events its notice named, less those held back since or deleted */
    public function unheld(GuestDataRetention $retention): array
    {
        $ids = $retention->getRunEventIds();

        return [] === $ids ? [] : Vec\map(
            $this->connection->fetchFirstColumn(
                <<<'SQL'
                    SELECT e.id FROM events e
                    WHERE  e.id IN (:ids) AND e.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM guest_data_holds h WHERE h.event_id = e.id)
                    ORDER BY e.closes_at, e.name, e.id
                    SQL,
                ['ids' => $ids],
                ['ids' => ArrayParameterType::STRING],
            ),
            static fn (mixed $id): string => Type\string()->coerce($id),
        );
    }

    /**
     * @param array<string, mixed>                     $parameters
     * @param array<string, string|ArrayParameterType> $types
     *
     * @return list<RunEvent>
     */
    private function events(string $where, array $parameters, array $types): array
    {
        $rows = $this->connection->fetchAllAssociative(
            <<<SQL
                SELECT e.id, e.name, e.closes_at
                FROM   events e
                WHERE  {$where}
                  AND  e.deleted_at IS NULL
                  AND  e.closes_at IS NOT NULL
                  AND  EXISTS (SELECT 1 FROM guests g WHERE g.event_id = e.id AND g.erased_at IS NULL)
                ORDER BY e.closes_at, e.name, e.id
                SQL,
            $parameters,
            $types,
        );

        return Vec\map($rows, static fn (array $row): RunEvent => new RunEvent(
            Type\string()->coerce($row['id']),
            Type\string()->coerce($row['name']),
            new DateTimeImmutable(Type\string()->coerce($row['closes_at']), new DateTimeZone('UTC')),
        ));
    }
}
