<?php

declare(strict_types=1);

namespace App\Domain\Guest\TheirData;

use App\Deletion\DeletionRecords;
use App\Deletion\Exception\EntriesUnreadable;
use App\Deletion\KeptEntries;
use App\Entity\GuestErasure;
use App\Storage\ObjectStore;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** The record of erasures (sc-30204), ids only, kept outside the database so a restore of an older backup can replay it. */
final readonly class ErasureRecords
{
    public const string PREFIX = 'guest-erasures/';

    public function __construct(
        private ObjectStore $objectStore,
        private ClockInterface $clock,
        private KeptEntries $keptEntries,
    ) {
    }

    public function keep(GuestErasure $erasure): void
    {
        $this->objectStore->keep(
            self::PREFIX . $erasure->getId()->toRfc4122() . '.json',
            Json\encode([
                'erasedAt' => $erasure->getAskedAt()->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d\TH:i:s\Z'),
                'guests' => $erasure->getGuestIds(),
                'events' => $erasure->getEventIds(),
                'wholeEvents' => $erasure->isWholeEvents(),
            ]),
            'application/json',
        );
    }

    /**
     * @return list<array{erasedAt: DateTimeImmutable, guests: list<string>, events: list<string>, wholeEvents: bool}> each entry a backup may still predate
     *
     * @throws EntriesUnreadable naming every entry it could not read, before any is returned
     */
    public function kept(): array
    {
        $expiredAt = $this->expiredAt();

        return Vec\filter($this->keptEntries->readAll(self::PREFIX, 'guest erasure', $this->parse(...)), static fn (array $record): bool => $record['erasedAt'] > $expiredAt);
    }

    public function discardExpired(): int
    {
        $expiredAt = $this->expiredAt();

        return $this->keptEntries->discardExpired(self::PREFIX, 'guest erasure', fn (string $json): bool => $this->parse($json)['erasedAt'] <= $expiredAt);
    }

    private function expiredAt(): DateTimeImmutable
    {
        return $this->clock->now()->sub(new DateInterval(DeletionRecords::KEPT_FOR));
    }

    /** @return array{erasedAt: DateTimeImmutable, guests: list<string>, events: list<string>, wholeEvents: bool} an entry kept before sc-210687 does not say, and reads as one on request */
    private function parse(string $json): array
    {
        $record = Type\shape([
            'erasedAt' => Type\non_empty_string(),
            'guests' => Type\vec(Type\string()),
            'events' => Type\vec(Type\string()),
            'wholeEvents' => Type\optional(Type\bool()),
        ])->coerce(Json\decode($json));

        return ['erasedAt' => new DateTimeImmutable($record['erasedAt']), 'guests' => $record['guests'], 'events' => $record['events'], 'wholeEvents' => $record['wholeEvents'] ?? false];
    }
}
