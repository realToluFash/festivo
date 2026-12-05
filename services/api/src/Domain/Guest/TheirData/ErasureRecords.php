<?php

declare(strict_types=1);

namespace App\Domain\Guest\TheirData;

use App\Entity\GuestErasure;
use App\Storage\ObjectStore;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Json;
use Psl\Type;
use Psr\Clock\ClockInterface;

/**
 * The record of erasures (sc-30204), kept outside the database in the private bucket: each erasure's guest ids and time, and no name or contact detail.
 * A restore replays it before the API serves, so a backup taken before an erasure brings none of its guests back. Kept as long as the oldest backup that could predate it.
 */
final readonly class ErasureRecords
{
    public const string PREFIX = 'guest-erasures/';

    /** Backups are deleted 35 days after they are taken (sc-30204); a day more covers the night's backup still running. */
    public const string KEPT_FOR = 'P36D';

    public function __construct(
        private ObjectStore $objectStore,
        private ClockInterface $clock,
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
            ]),
            'application/json',
        );
    }

    /** @return iterable<array{guests: list<string>, events: list<string>}> each record still kept, those older than every backup deleted on the way */
    public function kept(): iterable
    {
        $before = $this->clock->now()->sub(new DateInterval(self::KEPT_FOR));

        foreach ($this->objectStore->keptUnder(self::PREFIX) as $key) {
            $record = Type\shape([
                'erasedAt' => Type\string(),
                'guests' => Type\vec(Type\string()),
                'events' => Type\vec(Type\string()),
            ])->coerce(Json\decode($this->objectStore->readKept($key)));

            if (new DateTimeImmutable($record['erasedAt']) < $before) {
                $this->objectStore->discardKept($key);
                continue;
            }

            yield ['guests' => $record['guests'], 'events' => $record['events']];
        }
    }
}
