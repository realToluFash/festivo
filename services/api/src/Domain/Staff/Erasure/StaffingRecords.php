<?php

declare(strict_types=1);

namespace App\Domain\Staff\Erasure;

use App\Deletion\DeletionRecords;
use App\Deletion\Exception\EntriesUnreadable;
use App\Deletion\KeptEntries;
use App\Storage\ObjectStore;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Uid\Uuid;

/**
 * The record of staffing erasures (sc-206777), event ids and the minutes each kept, with the events whose service lost who did what (sc-207713) and whose door lost who recorded arrivals (sc-210692), outside the database so a restore of an older backup can replay it. A run writes one entry, under its own instant, so a run tried again writes the same one.
 *
 * @phpstan-type Kept array{erasedAt: DateTimeImmutable, events: array<string, ?int>, service: list<string>, door: list<string>}
 */
final readonly class StaffingRecords
{
    public const string PREFIX = 'staffing-erasures/';

    private const string NAMED = 'staffing erasure';

    public function __construct(
        private ObjectStore $objectStore,
        private ClockInterface $clock,
        private KeptEntries $keptEntries,
    ) {
    }

    /**
     * @param array<string, ?int> $events  each event's kept minutes
     * @param list<string>        $service
     * @param list<string>        $door
     */
    public function keep(Uuid $organisation, DateTimeImmutable $erasedAt, array $events, array $service, array $door): void
    {
        $at = $erasedAt->setTimezone(new DateTimeZone('UTC'));
        $this->objectStore->keep(
            self::PREFIX . $organisation->toRfc4122() . '-' . $at->format('Ymd\THis\Z') . '.json',
            Json\encode(['erasedAt' => $at->format('Y-m-d\TH:i:s\Z'), 'events' => $events, 'service' => $service, 'door' => $door]),
            'application/json',
        );
    }

    /**
     * @return list<Kept> each entry a backup may still predate
     *
     * @throws EntriesUnreadable naming every entry it could not read, before any is returned
     */
    public function kept(): array
    {
        $expiredAt = $this->expiredAt();

        return Vec\filter($this->keptEntries->readAll(self::PREFIX, self::NAMED, self::parse(...)), static fn (array $record): bool => $record['erasedAt'] > $expiredAt);
    }

    public function discardExpired(): int
    {
        $expiredAt = $this->expiredAt();

        return $this->keptEntries->discardExpired(self::PREFIX, self::NAMED, static fn (string $json): bool => self::parse($json)['erasedAt'] <= $expiredAt);
    }

    private function expiredAt(): DateTimeImmutable
    {
        return $this->clock->now()->sub(new DateInterval(DeletionRecords::KEPT_FOR));
    }

    /** @return Kept */
    private static function parse(string $json): array
    {
        $record = Type\shape([
            'erasedAt' => Type\non_empty_string(),
            'events' => Type\dict(Type\non_empty_string(), Type\nullable(Type\int())),
            'service' => Type\optional(Type\vec(Type\non_empty_string())),
            'door' => Type\optional(Type\vec(Type\non_empty_string())),
        ])->coerce(Json\decode($json));

        return ['erasedAt' => new DateTimeImmutable($record['erasedAt']), 'events' => $record['events'], 'service' => $record['service'] ?? [], 'door' => $record['door'] ?? []];
    }
}
