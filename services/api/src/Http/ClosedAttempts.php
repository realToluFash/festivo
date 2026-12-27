<?php

declare(strict_types=1);

namespace App\Http;

use App\Entity\Event;
use App\Entity\User;
use App\Enum\KeyedAction;
use App\Http\Exception\ApiException;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Str;
use Psr\Clock\ClockInterface;

/** The Idempotency-Keys whose host was told nothing came of them (sc-203546), so the same request arriving later is refused. */
final readonly class ClosedAttempts
{
    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /** Held until the transaction ends: taken before looking for what the attempt wrote, it stops one being written while it is being closed. */
    public function lock(KeyedAction $action, Event $event, User $by, string $key): void
    {
        $this->connection->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(:hold, 0))', ['hold' => self::lockFor($action, $event, $by, $key)]);
    }

    /** Only under `lock`, once nothing the attempt wrote was found. */
    public function close(KeyedAction $action, Event $event, User $by, string $key): void
    {
        $this->connection->executeStatement(
            Str\format('INSERT INTO %s (event_id, %s, idempotency_key, closed_at) VALUES (:event, :by, :key, :now) ON CONFLICT DO NOTHING', $action->closedTable(), $action->byColumn()),
            [...self::of($event, $by, $key), 'now' => $this->clock->now()],
            ['now' => Types::DATETIME_IMMUTABLE],
        );
    }

    /** Refused 409 once closed. Called inside the transaction that writes what the attempt asks for. */
    public function requireOpen(KeyedAction $action, Event $event, User $by, string $key): void
    {
        $this->lock($action, $event, $by, $key);

        if (false !== $this->connection->fetchOne(Str\format('SELECT 1 FROM %s WHERE event_id = :event AND %s = :by AND idempotency_key = :key', $action->closedTable(), $action->byColumn()), self::of($event, $by, $key))) {
            throw ApiException::conflict($action->closedRefusal());
        }
    }

    public static function lockFor(KeyedAction $action, Event $event, User $by, string $key): string
    {
        return $action->value . '-attempt:' . $event->getId()->toRfc4122() . ':' . $by->getId()->toRfc4122() . ':' . $key;
    }

    /** @return array{event: string, by: string, key: string} */
    private static function of(Event $event, User $by, string $key): array
    {
        return ['event' => $event->getId()->toRfc4122(), 'by' => $by->getId()->toRfc4122(), 'key' => $key];
    }
}
