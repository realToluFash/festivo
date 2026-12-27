<?php

declare(strict_types=1);

namespace App\Domain\Staff\Erasure;

use App\Entity\ServiceItem;
use App\Entity\ServicePlate;
use App\Entity\ServiceStep;
use App\Entity\ServiceTray;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use LogicException;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** Erases who did what during an event's service (sc-207713): every name and link on its service records, those inside the copies its steps keep included. What happened, when and why stays. */
final readonly class ServiceAttributionEraser
{
    /** SQL true of an event `e` with any of it still held. */
    public const string LEFT_TO_ERASE = <<<'SQL'
        (e.service_attribution_erased_at IS NULL AND (
            EXISTS (SELECT 1 FROM guest_requests r WHERE r.event_id = e.id AND COALESCE(r.raised_by_id, r.taken_by_id, r.closed_by_id) IS NOT NULL)
            OR EXISTS (SELECT 1 FROM service_runs r WHERE r.event_id = e.id AND COALESCE(r.started_by_id, r.ended_by_id) IS NOT NULL)
            OR EXISTS (SELECT 1 FROM service_firings f WHERE f.event_id = e.id AND f.fired_by_id IS NOT NULL)
            OR EXISTS (SELECT 1 FROM service_queues q WHERE q.event_id = e.id AND q.changed_by_id IS NOT NULL)
            OR EXISTS (SELECT 1 FROM service_asks a WHERE a.event_id = e.id AND a.asked_by_id IS NOT NULL)
            OR EXISTS (SELECT 1 FROM service_replacements r WHERE r.event_id = e.id AND r.by_id IS NOT NULL)
            OR EXISTS (SELECT 1 FROM plate_changes c WHERE c.event_id = e.id AND c.made_by_id IS NOT NULL)
            OR EXISTS (SELECT 1 FROM service_plates_per_trip p WHERE p.event_id = e.id)
            OR EXISTS (
                SELECT 1 FROM service_items i
                WHERE  i.event_id = e.id
                  AND  (i.changed_by_id IS NOT NULL
                        OR jsonb_path_exists(i.run_outs::jsonb, '$[*].by ? (@ != null)')
                        OR jsonb_path_exists(i.run_outs::jsonb, '$[*].availableBy ? (@ != null)')
                        OR jsonb_path_exists(i.standing::jsonb, '$.by ? (@ != null)'))
            )
            OR EXISTS (
                SELECT 1 FROM service_trays t
                WHERE  t.event_id = e.id
                  AND  (t.waiter_id IS NOT NULL
                        OR jsonb_path_exists(t.steps::jsonb, '$[*].by ? (@ != null)')
                        OR jsonb_path_exists(t.steps::jsonb, '$[*].from ? (@ != null)')
                        OR jsonb_path_exists(t.steps::jsonb, '$[*].to ? (@ != null)'))
            )
            OR EXISTS (
                SELECT 1 FROM service_plates p
                WHERE  p.event_id = e.id
                  AND  (jsonb_path_exists(p.steps::jsonb, '$[*].by ? (@ != null)')
                        OR jsonb_path_exists(p.sent_back::jsonb, '$[*].by ? (@ != null)')
                        OR jsonb_path_exists(p.sent_back::jsonb, '$[*].steps[*].by ? (@ != null)')
                        OR jsonb_path_exists(p.changes::jsonb, '$[*].by ? (@ != null)'))
            )
            OR EXISTS (
                SELECT 1 FROM service_steps s
                WHERE  s.event_id = e.id
                  AND  (s.by_id IS NOT NULL
                        OR jsonb_path_exists(s.before::jsonb, '$.plates.*.steps[*].by ? (@ != null)')
                        OR jsonb_path_exists(s.before::jsonb, '$.plates.*.sentBack[*].by ? (@ != null)')
                        OR jsonb_path_exists(s.before::jsonb, '$.plates.*.sentBack[*].steps[*].by ? (@ != null)')
                        OR jsonb_path_exists(s.before::jsonb, '$.trays.*[*].by ? (@ != null)')
                        OR jsonb_path_exists(s.before::jsonb, '$.trays.*[*].from ? (@ != null)')
                        OR jsonb_path_exists(s.before::jsonb, '$.trays.*[*].to ? (@ != null)')
                        OR jsonb_path_exists(s.before::jsonb, '$.items.*.changedBy ? (@ != null)'))
            )
        ))
        SQL;

    /** Every column that links to who acted, by table; service_plates_per_trip is nothing but a person's, so its rows go. */
    private const array LINKS = [
        'guest_requests' => ['raised_by_id', 'taken_by_id', 'closed_by_id'],
        'service_runs' => ['started_by_id', 'ended_by_id'],
        'service_firings' => ['fired_by_id'],
        'service_queues' => ['changed_by_id'],
        'service_asks' => ['asked_by_id'],
        'service_replacements' => ['by_id'],
        'plate_changes' => ['made_by_id'],
        'service_items' => ['changed_by_id'],
        'service_trays' => ['waiter_id'],
        'service_steps' => ['by_id'],
    ];

    /** The columns that name people inside JSON, by table. */
    private const array COPIES = [
        'service_items' => ['run_outs', 'standing'],
        'service_trays' => ['steps'],
        'service_plates' => ['steps', 'sent_back', 'changes'],
        'service_steps' => ['before'],
    ];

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

        $events = ['events' => $eventIds];
        $types = ['events' => ArrayParameterType::STRING, 'at' => Types::DATETIME_IMMUTABLE];

        foreach (self::LINKS as $table => $columns) {
            $cleared = Str\join(Vec\map($columns, static fn (string $column): string => $column . ' = NULL'), ', ');
            $this->connection->executeStatement(Str\format('UPDATE %s SET %s WHERE event_id IN (:events)', $table, $cleared), $events, $types);
        }

        $this->connection->executeStatement('DELETE FROM service_plates_per_trip WHERE event_id IN (:events)', $events, $types);

        foreach (self::COPIES as $table => $columns) {
            foreach ($eventIds as $eventId) {
                $this->rewrite($table, $columns, $eventId);
            }
        }

        $this->connection->executeStatement('UPDATE events SET service_attribution_erased_at = :at WHERE id IN (:events)', [...$events, 'at' => $at], $types);
    }

    /**
     * In batches, since a night's steps are too many to hold at once.
     *
     * @param non-empty-list<string> $columns
     */
    private function rewrite(string $table, array $columns, string $eventId): void
    {
        $ids = $this->connection->fetchFirstColumn(Str\format('SELECT id FROM %s WHERE event_id = :event', $table), ['event' => $eventId]);

        foreach (Vec\chunk($ids, 200) as $chunk) {
            $rows = $this->connection->fetchAllAssociative(
                Str\format('SELECT id, %s FROM %s WHERE id IN (:ids)', Str\join($columns, ', '), $table),
                ['ids' => $chunk],
                ['ids' => ArrayParameterType::STRING],
            );

            foreach ($rows as $row) {
                $cleared = [];

                foreach ($columns as $column) {
                    $was = null === $row[$column] ? [] : Json\typed(Type\string()->coerce($row[$column]), Type\dict(Type\array_key(), Type\mixed()));

                    if ([] !== $was) {
                        $cleared[$column] = Json\encode(self::cleared($table . '.' . $column, $was));
                    }
                }

                if ([] !== $cleared) {
                    $this->connection->update($table, $cleared, ['id' => $row['id']]);
                }
            }
        }
    }

    private static function cleared(string $column, mixed $was): array
    {
        return match ($column) {
            'service_items.run_outs' => ServiceItem::unattributedRunOuts($was),
            'service_items.standing' => ServiceItem::unattributedStanding($was),
            'service_trays.steps' => ServiceTray::unattributed($was),
            'service_plates.steps' => ServicePlate::unattributedSteps($was),
            'service_plates.sent_back' => ServicePlate::unattributedSentBack($was),
            'service_plates.changes' => Vec\map($was, static fn (array $one): array => [...$one, 'by' => null]),
            'service_steps.before' => ServiceStep::unattributed($was),
            default => throw new LogicException($column . ' names nobody.'),
        };
    }
}
