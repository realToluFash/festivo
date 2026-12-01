<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\GuestMessages\GuestMessageSerialiser;
use App\Domain\Messaging\Interfaces\AutomaticSendsInterface;
use App\Entity\Event;
use App\Enum\NotificationDeliveryStatus;
use DateTimeImmutable;
use DateTimeInterface;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/**
 * Each day's Reminders to answer as Messages lists it (sc-3974): its audience is every guest it went to or could not reach, and never one who answered in between or whom the cap held back, so a day with nobody in it is not a send.
 */
final readonly class AnswerReminderSends implements AutomaticSendsInterface
{
    public const string NAME = 'reminders';

    private const array AUDIENCE = [NotificationDeliveryStatus::Pending, NotificationDeliveryStatus::Sent, NotificationDeliveryStatus::Failed];

    public function __construct(
        private Connection $connection,
        private GuestMessageSerialiser $guestMessageSerialiser,
    ) {
    }

    public function list(Event $event): array
    {
        $rows = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT source_id, MIN(due_at) AS sent_at
                FROM notification_deliveries
                WHERE type = :type AND event_id = :event AND status IN (:audience)
                GROUP BY source_id
                ORDER BY sent_at DESC
                SQL,
            [
                'type' => AnswerReminder::NAME,
                'event' => $event->getId()->toRfc4122(),
                'audience' => self::audience(),
            ],
            ['audience' => ArrayParameterType::STRING],
        );
        $sourceIds = Vec\map($rows, static fn (array $row): string => Type\string()->coerce($row['source_id']));
        $counts = $this->guestMessageSerialiser->counts(AnswerReminder::NAME, $sourceIds, self::AUDIENCE);

        return Vec\map($rows, static fn (array $row): array => [
            ...self::summary(Type\string()->coerce($row['source_id']), $row['sent_at']),
            ...$counts[Type\string()->coerce($row['source_id'])],
        ]);
    }

    public function details(Event $event, string $day, bool $addresses): ?array
    {
        $sourceId = $event->getId()->toRfc4122() . ':' . $day;
        $sentAt = $this->connection->fetchOne(
            'SELECT MIN(due_at) FROM notification_deliveries WHERE type = :type AND source_id = :source AND status IN (:audience)',
            ['type' => AnswerReminder::NAME, 'source' => $sourceId, 'audience' => self::audience()],
            ['audience' => ArrayParameterType::STRING],
        );

        if (null === $sentAt || false === $sentAt) {
            return null;
        }

        $deliveries = $this->guestMessageSerialiser->deliveries(AnswerReminder::NAME, $sourceId, $addresses, self::AUDIENCE);

        return [
            ...self::summary($sourceId, $sentAt),
            'reached' => GuestMessageSerialiser::reached($deliveries),
            'deliveries' => $deliveries,
            'sending' => GuestMessageSerialiser::sending($deliveries),
        ];
    }

    /** @return array<string, mixed> */
    private static function summary(string $sourceId, mixed $sentAt): array
    {
        return [
            'id' => Str\after_last($sourceId, ':') ?? $sourceId,
            'name' => self::NAME,
            'channels' => ['email'],
            'sentAt' => new DateTimeImmutable(Type\string()->coerce($sentAt))->format(DateTimeInterface::ATOM),
        ];
    }

    /** @return list<string> */
    private static function audience(): array
    {
        return Vec\map(self::AUDIENCE, static fn (NotificationDeliveryStatus $status): string => $status->value);
    }
}
