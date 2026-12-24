<?php

declare(strict_types=1);

namespace App\Domain\Messaging\GuestMessages;

use App\Entity\Event;
use App\Entity\GuestMessage;
use App\Entity\User;
use App\Http\Exception\ApiException;
use App\Repository\GuestMessageRepository;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psr\Clock\ClockInterface;

/** What became of a send whose answer its host never had (sc-203546), by the Idempotency-Key it went with. */
final readonly class GuestMessageAttempts
{
    /** How long after the press a request may still be on its way: until then, finding no message proves nothing. */
    private const string MAY_STILL_ARRIVE = 'PT2M';

    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
        private GuestMessageRepository $guestMessageRepository,
    ) {
    }

    public function find(Event $event, User $by, string $key): ?GuestMessage
    {
        return $this->guestMessageRepository->findOneBy(['event' => $event, 'createdBy' => $by, 'idempotencyKey' => $key]);
    }

    /** Whether the attempt was never accepted and no longer can be; answering true is what makes it so. */
    public function close(Event $event, User $by, string $key, DateTimeImmutable $pressedAt): bool
    {
        $now = $this->clock->now();

        if ($now < $pressedAt->add(new DateInterval(self::MAY_STILL_ARRIVE))) {
            return false;
        }

        return $this->connection->transactional(function () use ($event, $by, $key, $now): bool {
            $this->lock($event, $by, $key);
            $of = self::of($event, $by, $key);

            if (false !== $this->connection->fetchOne('SELECT 1 FROM guest_messages WHERE event_id = :event AND created_by_id = :by AND idempotency_key = :key', $of)) {
                return false;
            }

            $this->connection->executeStatement(
                'INSERT INTO guest_message_closed_attempts (event_id, created_by_id, idempotency_key, closed_at) VALUES (:event, :by, :key, :now) ON CONFLICT DO NOTHING',
                [...$of, 'now' => $now],
                ['now' => Types::DATETIME_IMMUTABLE],
            );

            return true;
        });
    }

    /** Called inside the transaction that writes the message: its lock is what stops one being accepted while it is being closed. */
    public function requireOpen(Event $event, User $by, string $key): void
    {
        $this->lock($event, $by, $key);

        if (false !== $this->connection->fetchOne('SELECT 1 FROM guest_message_closed_attempts WHERE event_id = :event AND created_by_id = :by AND idempotency_key = :key', self::of($event, $by, $key))) {
            throw ApiException::conflict('guest_message.attempt_closed');
        }
    }

    /** The advisory lock's key for an attempt, held until the transaction ends. */
    public static function lockFor(Event $event, User $by, string $key): string
    {
        return 'guest-message-attempt:' . $event->getId()->toRfc4122() . ':' . $by->getId()->toRfc4122() . ':' . $key;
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
