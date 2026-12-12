<?php

declare(strict_types=1);

namespace App\Domain\Guest\TheirData;

use App\Deletion\DeletionRecords;
use App\Deletion\Exception\EntriesUnreadable;
use App\Entity\GuestErasure;
use App\Storage\ObjectStore;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psr\Clock\ClockInterface;
use Psr\Log\LoggerInterface;
use Throwable;

/** The record of erasures (sc-30204), ids only, kept outside the database so a restore of an older backup can replay it. */
final readonly class ErasureRecords
{
    public const string PREFIX = 'guest-erasures/';

    public function __construct(
        private ObjectStore $objectStore,
        private ClockInterface $clock,
        private LoggerInterface $logger,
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

    /**
     * @return list<array{guests: list<string>, events: list<string>}> each entry a backup may still predate
     *
     * @throws EntriesUnreadable naming every entry it could not read, before any is returned
     */
    public function kept(): array
    {
        $expiredAt = $this->expiredAt();
        $kept = [];
        $unreadable = [];

        foreach ($this->objectStore->keptUnder(self::PREFIX) as $key) {
            try {
                $record = $this->read($key);
            } catch (Throwable $e) {
                $this->logger->error(Str\format('The guest erasure entry %s could not be read; nothing in the record of guest erasures is replayed until it can be.', $key), ['exception' => $e]);
                $unreadable[] = $key;

                continue;
            }

            if ($record['erasedAt'] > $expiredAt) {
                $kept[] = ['guests' => $record['guests'], 'events' => $record['events']];
            }
        }

        if ([] !== $unreadable) {
            throw new EntriesUnreadable($unreadable);
        }

        return $kept;
    }

    /** An entry that cannot be read cannot be dated, and may name an erasure a restore still has to replay, so it stays. */
    public function discardExpired(): int
    {
        $expiredAt = $this->expiredAt();
        $discarded = 0;

        foreach ($this->objectStore->keptUnder(self::PREFIX) as $key) {
            try {
                if ($this->read($key)['erasedAt'] > $expiredAt) {
                    continue;
                }

                $this->objectStore->discardKept($key);
                ++$discarded;
            } catch (Throwable $e) {
                $this->logger->error(Str\format('The guest erasure entry %s could not be read or discarded; it is left where it is.', $key), ['exception' => $e]);
            }
        }

        return $discarded;
    }

    private function expiredAt(): DateTimeImmutable
    {
        return $this->clock->now()->sub(new DateInterval(DeletionRecords::KEPT_FOR));
    }

    /** @return array{erasedAt: DateTimeImmutable, guests: list<string>, events: list<string>} */
    private function read(string $key): array
    {
        $record = Type\shape([
            'erasedAt' => Type\non_empty_string(),
            'guests' => Type\vec(Type\string()),
            'events' => Type\vec(Type\string()),
        ])->coerce(Json\decode($this->objectStore->readKept($key)));

        return ['erasedAt' => new DateTimeImmutable($record['erasedAt']), 'guests' => $record['guests'], 'events' => $record['events']];
    }
}
