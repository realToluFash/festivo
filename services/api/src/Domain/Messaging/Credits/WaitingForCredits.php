<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Credits;

use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\Interfaces\AutomaticSendsInterface;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationHold;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Type;
use Psl\Vec;

/** An event's texts and WhatsApp messages held for credits (sc-3932), in the order they were held, which is the order they are tried when credits arrive. */
final readonly class WaitingForCredits
{
    public function __construct(
        private Connection $connection,
        private AutomaticSendsInterface $automaticSends,
    ) {
    }

    /** How many rows {@see on()} shows. */
    public function toGuestsOn(Event $event): int
    {
        return Type\int()->coerce($this->connection->fetchOne(
            <<<'SQL'
                SELECT COUNT(*)
                FROM notification_deliveries d
                WHERE d.event_id = :event AND d.status = :pending AND d.held = :credits AND d.channel IN (:channels) AND d.recipient_kind = :guest
                SQL,
            [...$this->held($event), 'guest' => NotificationAudienceKind::Guest->value],
            ['channels' => ArrayParameterType::STRING],
        ));
    }

    /**
     * Only the event's guests: a text to someone as staff is not one, even when they are also on the guest list (sc-77904).
     *
     * @return list<array{id: string, guestId: string, guestName: ?string, channel: string, messageId: ?string, automatic: ?string}>
     */
    public function on(Event $event): array
    {
        $rows = Type\vec(Type\shape([
            'id' => Type\string(),
            'recipient_id' => Type\string(),
            'full_name' => Type\nullable(Type\string()),
            'channel' => Type\string(),
            'type' => Type\string(),
            'source_id' => Type\string(),
        ]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT d.id, d.recipient_id, g.full_name, d.channel, d.type, d.source_id
                FROM notification_deliveries d
                LEFT JOIN guests g ON g.id = d.recipient_id
                WHERE d.event_id = :event AND d.status = :pending AND d.held = :credits AND d.channel IN (:channels) AND d.recipient_kind = :guest
                ORDER BY d.created_at, d.id
                SQL,
            [...$this->held($event), 'guest' => NotificationAudienceKind::Guest->value],
            ['channels' => ArrayParameterType::STRING],
        ));

        return Vec\map($rows, fn (array $row): array => [
            'id' => $row['id'],
            'guestId' => $row['recipient_id'],
            'guestName' => $row['full_name'],
            'channel' => $row['channel'],
            'messageId' => GuestMessageNotice::NAME === $row['type'] ? $row['source_id'] : null,
            'automatic' => GuestMessageNotice::NAME === $row['type'] ? null : $this->automaticSends->nameOf($row['type']) ?? $row['type'],
        ]);
    }

    /**
     * Every text and WhatsApp message an organisation's events hold for credits, guests' and staff's alike, counted by event and channel, for support's Billing page (sc-3952).
     *
     * @return list<array{eventId: string, event: string, channel: string, count: int}>
     */
    public function byEventIn(Organisation $organisation): array
    {
        return Vec\map(Type\vec(Type\shape([
            'event_id' => Type\string(),
            'name' => Type\string(),
            'channel' => Type\string(),
            'held' => Type\int(),
        ]))->coerce($this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT e.id AS event_id, e.name, d.channel, COUNT(*)::int AS held
                FROM notification_deliveries d
                JOIN events e ON e.id = d.event_id
                WHERE e.organisation_id = :organisation AND d.status = :pending AND d.held = :credits AND d.channel IN (:channels)
                GROUP BY e.id, e.name, d.channel
                ORDER BY MIN(d.created_at), e.id, d.channel
                SQL,
            [
                'organisation' => $organisation->getId()->toRfc4122(),
                'pending' => NotificationDeliveryStatus::Pending->value,
                'credits' => NotificationHold::Credits->value,
                'channels' => [NotificationChannel::Sms->value, NotificationChannel::WhatsApp->value],
            ],
            ['channels' => ArrayParameterType::STRING],
        )), static fn (array $row): array => ['eventId' => $row['event_id'], 'event' => $row['name'], 'channel' => $row['channel'], 'count' => $row['held']]);
    }

    /** @return array{event: string, pending: string, credits: string, channels: list<string>} */
    private function held(Event $event): array
    {
        return [
            'event' => $event->getId()->toRfc4122(),
            'pending' => NotificationDeliveryStatus::Pending->value,
            'credits' => NotificationHold::Credits->value,
            'channels' => [NotificationChannel::Sms->value, NotificationChannel::WhatsApp->value],
        ];
    }
}
