<?php

declare(strict_types=1);

namespace App\Domain\Menu\Kitchen;

use App\Entity\Event;
use App\Entity\KitchenCopy;
use App\Entity\User;
use App\Http\Exception\ApiException;
use App\Repository\KitchenCopyRepository;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psr\Clock\ClockInterface;

/** What became of a press of Give final numbers… whose answer its host never had (sc-209019), by the Idempotency-Key it went with. */
final readonly class KitchenCopyAttempts
{
    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
        private KitchenCopyRepository $kitchenCopyRepository,
    ) {
    }

    public function find(Event $event, User $by, string $key): ?KitchenCopy
    {
        return $this->kitchenCopyRepository->findOneBy(['event' => $event, 'recordedBy' => $by, 'idempotencyKey' => $key]);
    }

    /** The copy the press recorded, or null once it recorded none and no longer can: answering null is what closes it, though its PDF may still be being made. */
    public function settle(Event $event, User $by, string $key): ?KitchenCopy
    {
        return $this->connection->transactional(function () use ($event, $by, $key): ?KitchenCopy {
            $this->lock($event, $by, $key);
            $copy = $this->find($event, $by, $key);

            if (null === $copy) {
                $this->connection->executeStatement(
                    'INSERT INTO kitchen_copy_closed_attempts (event_id, recorded_by_id, idempotency_key, closed_at) VALUES (:event, :by, :key, :now) ON CONFLICT DO NOTHING',
                    [...self::of($event, $by, $key), 'now' => $this->clock->now()],
                    ['now' => Types::DATETIME_IMMUTABLE],
                );
            }

            return $copy;
        });
    }

    /** Refused 409 once closed. Inside the transaction that records the copy, its lock is what stops one being recorded while it is being closed. */
    public function requireOpen(Event $event, User $by, string $key): void
    {
        $this->lock($event, $by, $key);

        if (false !== $this->connection->fetchOne('SELECT 1 FROM kitchen_copy_closed_attempts WHERE event_id = :event AND recorded_by_id = :by AND idempotency_key = :key', self::of($event, $by, $key))) {
            throw ApiException::conflict('kitchen_sheet.attempt_closed');
        }
    }

    /** The advisory lock's key for an attempt, held until the transaction ends. */
    public static function lockFor(Event $event, User $by, string $key): string
    {
        return 'kitchen-copy-attempt:' . $event->getId()->toRfc4122() . ':' . $by->getId()->toRfc4122() . ':' . $key;
    }

    private function lock(Event $event, User $by, string $key): void
    {
        $this->connection->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(:hold, 0))', ['hold' => self::lockFor($event, $by, $key)]);
    }

    /** @return array{event: string, by: string, key: string} */
    private static function of(Event $event, User $by, string $key): array
    {
        return ['event' => $event->getId()->toRfc4122(), 'by' => $by->getId()->toRfc4122(), 'key' => $key];
    }
}
