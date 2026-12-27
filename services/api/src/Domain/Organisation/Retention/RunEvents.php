<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Retention;

use App\Domain\Organisation\Retention\Model\RunEvent;
use App\Domain\Staff\Erasure\DoorAttributionEraser;
use App\Domain\Staff\Erasure\ServiceAttributionEraser;
use App\Domain\Staff\Erasure\StaffingEraser;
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

/** Which events a run takes (sc-30194): those whose end plus the period is at or before its instant, less any held back, and only while a guest of theirs, or on the fixed period their staffing (sc-206777), who did what during service (sc-207713) or who recorded arrivals at the door (sc-210692), is still to erase. A deleted one is left to its purge. */
final readonly class RunEvents
{
    private const string UNHELD = 'NOT EXISTS (SELECT 1 FROM guest_data_holds h WHERE h.event_id = e.id)';

    private const string GUESTS = 'EXISTS (SELECT 1 FROM guests g WHERE g.event_id = e.id AND g.erased_at IS NULL)';

    public function __construct(
        private Connection $connection,
    ) {
    }

    /** @return list<RunEvent> */
    public function of(Organisation $organisation, int $periodDays, DateTimeImmutable $runAt, bool $fixed): array
    {
        return $this->events(
            self::GUESTS,
            $fixed ? StaffingEraser::LEFT_TO_ERASE : 'FALSE',
            $fixed ? ServiceAttributionEraser::LEFT_TO_ERASE : 'FALSE',
            $fixed ? DoorAttributionEraser::LEFT_TO_ERASE : 'FALSE',
            'e.organisation_id = :organisation AND e.closes_at <= :cutoff',
            ['organisation' => $organisation->getId()->toRfc4122(), 'cutoff' => self::cutoff($periodDays, $runAt)],
            ['cutoff' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** @return list<RunEvent> what its notice named, less those held back since, deleted or already erased */
    public function named(GuestDataRetention $retention): array
    {
        return $this->events(
            'e.id IN (:guests) AND ' . self::GUESTS,
            'e.id IN (:staffing) AND ' . StaffingEraser::LEFT_TO_ERASE,
            'e.id IN (:service) AND ' . ServiceAttributionEraser::LEFT_TO_ERASE,
            'e.id IN (:door) AND ' . DoorAttributionEraser::LEFT_TO_ERASE,
            'e.id IN (:any)',
            self::ids($retention),
            ['guests' => ArrayParameterType::STRING, 'staffing' => ArrayParameterType::STRING, 'service' => ArrayParameterType::STRING, 'door' => ArrayParameterType::STRING, 'any' => ArrayParameterType::STRING],
        );
    }

    /** @return list<string> the events its notice named for guest data, less those held back since or deleted, and on the fixed period those that no longer ended long enough ago */
    public function guestsDue(GuestDataRetention $retention, DateTimeImmutable $runAt): array
    {
        return $this->due($retention, $retention->getRunEventIds(), $runAt, 'TRUE');
    }

    /** @return list<string> the events its notice named for staffing with any left to erase, on the same terms */
    public function staffingDue(GuestDataRetention $retention, DateTimeImmutable $runAt): array
    {
        return $retention->hasFixedPeriod() ? $this->due($retention, $retention->getRunStaffingEventIds(), $runAt, StaffingEraser::LEFT_TO_ERASE) : [];
    }

    /** @return list<string> the events its notice named for who did what during service with any left to erase, on the same terms */
    public function serviceDue(GuestDataRetention $retention, DateTimeImmutable $runAt): array
    {
        return $retention->hasFixedPeriod() ? $this->due($retention, $retention->getRunServiceEventIds(), $runAt, ServiceAttributionEraser::LEFT_TO_ERASE) : [];
    }

    /** @return list<string> the events its notice named for who recorded arrivals at the door with any left to erase, on the same terms */
    public function doorDue(GuestDataRetention $retention, DateTimeImmutable $runAt): array
    {
        return $retention->hasFixedPeriod() ? $this->due($retention, $retention->getRunDoorEventIds(), $runAt, DoorAttributionEraser::LEFT_TO_ERASE) : [];
    }

    /**
     * @param list<string> $ids
     *
     * @return list<string>
     */
    private function due(GuestDataRetention $retention, array $ids, DateTimeImmutable $runAt, string $left): array
    {
        $unheld = self::UNHELD;
        $ended = $retention->hasFixedPeriod() ? 'e.closes_at <= :cutoff' : 'TRUE';

        return [] === $ids ? [] : Vec\map(
            $this->connection->fetchFirstColumn(
                <<<SQL
                    SELECT e.id FROM events e
                    WHERE  e.id IN (:ids) AND e.deleted_at IS NULL AND {$unheld} AND {$ended} AND {$left}
                    ORDER BY e.closes_at, e.name, e.id
                    SQL,
                ['ids' => $ids, ...$retention->hasFixedPeriod() ? ['cutoff' => self::cutoff(GuestDataRetention::FIXED_DAYS, $runAt)] : []],
                ['ids' => ArrayParameterType::STRING, 'cutoff' => Types::DATETIME_IMMUTABLE],
            ),
            static fn (mixed $id): string => Type\string()->coerce($id),
        );
    }

    /** @return array{guests: list<string>, staffing: list<string>, service: list<string>, door: list<string>, any: list<string>} */
    private static function ids(GuestDataRetention $retention): array
    {
        $guests = $retention->getRunEventIds();
        $staffing = $retention->getRunStaffingEventIds();
        $service = $retention->getRunServiceEventIds();
        $door = $retention->getRunDoorEventIds();

        return ['guests' => $guests, 'staffing' => $staffing, 'service' => $service, 'door' => $door, 'any' => Vec\unique([...$guests, ...$staffing, ...$service, ...$door])];
    }

    /**
     * @param array<string, mixed>                     $parameters
     * @param array<string, string|ArrayParameterType> $types
     *
     * @return list<RunEvent>
     */
    private function events(string $guests, string $staffing, string $service, string $door, string $where, array $parameters, array $types): array
    {
        $unheld = self::UNHELD;
        $rows = $this->connection->fetchAllAssociative(
            <<<SQL
                SELECT due.id, due.name, due.closes_at, due.guests, due.staffing, due.service, due.door,
                       EXISTS (SELECT 1 FROM service_runs r WHERE r.event_id = due.id) AS service_report
                FROM (
                    SELECT e.id, e.name, e.closes_at, COALESCE({$guests}, FALSE) AS guests, COALESCE({$staffing}, FALSE) AS staffing, COALESCE({$service}, FALSE) AS service, COALESCE({$door}, FALSE) AS door
                    FROM   events e
                    WHERE  {$where} AND {$unheld}
                      AND  e.deleted_at IS NULL
                      AND  e.closes_at IS NOT NULL
                ) due
                WHERE  due.guests OR due.staffing OR due.service OR due.door
                ORDER BY due.closes_at, due.name, due.id
                SQL,
            $parameters,
            $types,
        );

        return Vec\map($rows, static fn (array $row): RunEvent => new RunEvent(
            Type\string()->coerce($row['id']),
            Type\string()->coerce($row['name']),
            new DateTimeImmutable(Type\string()->coerce($row['closes_at']), new DateTimeZone('UTC')),
            Type\bool()->coerce($row['guests']),
            Type\bool()->coerce($row['staffing']),
            Type\bool()->coerce($row['service']),
            Type\bool()->coerce($row['service_report']),
            Type\bool()->coerce($row['door']),
        ));
    }

    private static function cutoff(int $periodDays, DateTimeImmutable $runAt): DateTimeImmutable
    {
        return $runAt->sub(new DateInterval('P' . $periodDays . 'D'));
    }
}
