<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Card;

use App\Enum\ScheduledNotificationStatus;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Iter;
use Psl\Type;
use Psr\Clock\ClockInterface;

/** Erases who pressed an event's schedule from its stored cards (sc-210734). Each card's row stays, with its track, times and outcome. */
final readonly class RunOfShowCardEraser
{
    /** SQL true of an event `e` with a stored card that still links to who pressed. */
    public const string LEFT_TO_ERASE = "EXISTS (
        SELECT 1 FROM scheduled_notifications s
        WHERE  s.event_id = e.id AND s.type = '" . RunOfShowCard::NAME . "'
          AND  (jsonb_array_length(s.audience -> 'only') > 0
                OR s.fanned_out_after IS NOT NULL
                OR EXISTS (SELECT 1 FROM notification_deliveries d WHERE d.scheduled_notification_id = s.id))
    )";

    public const string OUTCOME = 'staffing erased';

    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /** @param list<string> $eventIds */
    public function wipe(array $eventIds): void
    {
        if ([] === $eventIds) {
            return;
        }

        $this->connection->transactional(function () use ($eventIds): void {
            $cards = ['events' => $eventIds, 'card' => RunOfShowCard::NAME];

            // An audience naming nobody reaches everybody with its permission, so a card still to go is cancelled. Cards before deliveries, as the worker locks them, so what a fan-out in progress wrote is deleted too.
            $this->connection->executeStatement(
                <<<'SQL'
                    UPDATE scheduled_notifications
                    SET    audience = jsonb_set(audience, '{only}', '[]'),
                           fanned_out_after = NULL,
                           outcome = CASE WHEN status = :pending THEN :outcome ELSE outcome END,
                           finished_at = CASE WHEN status = :pending THEN :now ELSE finished_at END,
                           held = CASE WHEN status = :pending THEN NULL ELSE held END,
                           claimed_until = CASE WHEN status = :pending THEN NULL ELSE claimed_until END,
                           status = CASE WHEN status = :pending THEN :cancelled ELSE status END
                    WHERE  event_id IN (:events) AND type = :card
                    SQL,
                [
                    ...$cards,
                    'pending' => ScheduledNotificationStatus::Pending->value,
                    'cancelled' => ScheduledNotificationStatus::Cancelled->value,
                    'outcome' => self::OUTCOME,
                    'now' => $this->clock->now(),
                ],
                ['events' => ArrayParameterType::STRING, 'now' => Types::DATETIME_IMMUTABLE],
            );
            $this->connection->executeStatement(
                'DELETE FROM notification_deliveries WHERE scheduled_notification_id IN (SELECT id FROM scheduled_notifications WHERE event_id IN (:events) AND type = :card)',
                $cards,
                ['events' => ArrayParameterType::STRING],
            );
        });
    }

    /** @return int how many events, each in a transaction of its own, so a run cut short leaves only the rest to the next */
    public function eraseAlreadyErased(): int
    {
        $events = Type\vec(Type\string())->coerce($this->connection->fetchFirstColumn(
            'SELECT e.id FROM events e WHERE e.staffing_erased_at IS NOT NULL AND ' . self::LEFT_TO_ERASE . ' ORDER BY e.staffing_erased_at, e.id',
        ));

        foreach ($events as $event) {
            $this->wipe([$event]);
        }

        return Iter\count($events);
    }
}
