<?php

declare(strict_types=1);

namespace App\Deletion;

use App\Deletion\Exception\EntriesUnreadable;
use App\Storage\ObjectStore;
use Closure;
use Psl\Str;
use Psl\Vec;
use Psr\Log\LoggerInterface;
use Throwable;

/** The entries of the record of deletions and of guest erasures: one that cannot be read is named by its key, stops a replay, and stops no discard (sc-159352). */
final readonly class KeptEntries
{
    public function __construct(
        private ObjectStore $objectStore,
        private LoggerInterface $logger,
    ) {
    }

    /**
     * @template T
     *
     * @param Closure(string): T $parse
     *
     * @return list<T> by key
     *
     * @throws EntriesUnreadable naming every entry it could not read, before any is returned
     */
    public function readAll(string $prefix, string $record, Closure $parse): array
    {
        $entries = [];
        $unreadable = [];

        foreach (Vec\sort($this->objectStore->keptUnder($prefix)) as $key) {
            try {
                $entries[] = $parse($this->objectStore->readKept($key));
            } catch (Throwable $e) {
                $this->logger->error(Str\format('The %s entry %s could not be read; nothing in the record of %ss is replayed until it can be.', $record, $key, $record), ['exception' => $e]);
                $unreadable[] = $key;
            }
        }

        if ([] !== $unreadable) {
            throw new EntriesUnreadable($unreadable);
        }

        return $entries;
    }

    /** @param Closure(string): bool $expired */
    public function discardExpired(string $prefix, string $record, Closure $expired): int
    {
        $discarded = 0;

        foreach ($this->objectStore->keptUnder($prefix) as $key) {
            try {
                if (!$expired($this->objectStore->readKept($key))) {
                    continue;
                }

                $this->objectStore->discardKept($key);
                ++$discarded;
            } catch (Throwable $e) {
                $this->logger->error(Str\format('The %s entry %s could not be read or discarded; it is left where it is.', $record, $key), ['exception' => $e]);
            }
        }

        return $discarded;
    }
}
