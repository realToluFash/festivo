<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\GuestMessages\GuestMessageSerialiser;
use App\Entity\Event;
use App\Enum\NotificationDeliveryStatus;
use DateTimeImmutable;
use DateTimeInterface;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/**
 * Each day's Reminders to answer as Messages lists it (sc-3974): its audience is every guest it went to, could not reach, or whose text came too late, and never one who answered in between or whom the cap held back, so a day with nobody in it is not a send. It names the channels it went by (sc-112821).
 */
final readonly class AnswerReminderSends
{
    public const string NAME = 'reminders';

    private const array AUDIENCE = [NotificationDeliveryStatus::Pending, NotificationDeliveryStatus::Sent, NotificationDeliveryStatus::Failed, NotificationDeliveryStatus::TooLate];

    public function __construct(
        private Connection $connection,
        private GuestMessageSerialiser $guestMessageSerialiser,
    ) {
    }

    /** @return list<array<string, mixed>> newest first, each with its counts only */
    public function list(Event $event): array
    {
        $rows = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT source_id, MIN(due_at) AS sent_at, ARRAY_TO_JSON(ARRAY_AGG(DISTINCT channel ORDER BY channel)) AS channels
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
            ...self::summary(Type\string()->coerce($row['source_id']), $row['sent_at'], Json\typed(Type\string()->coerce($row['channels']), Type\vec(Type\string()))),
            ...$counts[Type\string()->coerce($row['source_id'])],
        ]);
    }

    public function nameOf(string $notificationType): ?string
    {
        return AnswerReminder::NAME === $notificationType ? self::NAME : null;
    }

    /** @return array<string, mixed>|null */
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
            ...self::summary($sourceId, $sentAt, Vec\sort(Vec\unique(Vec\map($deliveries, static fn (array $delivery): string => Type\string()->coerce($delivery['channel']))))),
            'reached' => GuestMessageSerialiser::reached($deliveries),
            'deliveries' => $deliveries,
            'sending' => GuestMessageSerialiser::sending($deliveries),
        ];
    }

    /**
     * @param list<string> $channels email before sms, as a manual send's head names them
     *
     * @return array<string, mixed>
     */
    private static function summary(string $sourceId, mixed $sentAt, array $channels): array
    {
        return [
            'id' => Str\after_last($sourceId, ':') ?? $sourceId,
            'name' => self::NAME,
            'channels' => $channels,
            'sentAt' => new DateTimeImmutable(Type\string()->coerce($sentAt))->format(DateTimeInterface::ATOM),
        ];
    }

    /** @return list<string> */
    private static function audience(): array
    {
        return Vec\map(self::AUDIENCE, static fn (NotificationDeliveryStatus $status): string => $status->value);
    }
}
