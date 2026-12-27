<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Entity\Event;
use App\Enum\AskAgain;
use App\Enum\GuestReply;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\ScheduledNotificationStatus;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Psl\Dict;
use Psl\Type;
use Psl\Vec;

/** How each guest's own day to be asked again went (sc-1363), read from that day's Reminders to answer and never from the clock alone: sent once it went to them on any channel, pending while its send or one of their channels still waits (a text held for 09:00 or for credits), and Not sent: too late when neither, each channel lapsed, the cap held them back, or nothing could reach them. */
final readonly class AskAgainSends
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    /** @return array<string, array{sent: bool, pending: bool}> by guest id, only for a day whose 10:00 has come */
    public function of(Event $event, DateTimeImmutable $now): array
    {
        $rows = $this->connection->fetchAllAssociative(
            <<<'SQL'
                SELECT g.id, TO_CHAR(g.ask_again_on, 'YYYY-MM-DD') AS day,
                    EXISTS (
                        SELECT 1 FROM notification_deliveries d
                        WHERE d.type = :type AND d.source_id = :prefix || TO_CHAR(g.ask_again_on, 'YYYY-MM-DD')
                          AND d.recipient_kind = :kind AND d.recipient_id = g.id AND d.status = :sent
                    ) AS sent,
                    EXISTS (
                        SELECT 1 FROM notification_deliveries d
                        WHERE d.type = :type AND d.source_id = :prefix || TO_CHAR(g.ask_again_on, 'YYYY-MM-DD')
                          AND d.recipient_kind = :kind AND d.recipient_id = g.id AND d.status = :pending
                    ) OR EXISTS (
                        SELECT 1 FROM scheduled_notifications s
                        WHERE s.type = :type AND s.source_id = :prefix || TO_CHAR(g.ask_again_on, 'YYYY-MM-DD') AND s.status = :scheduled
                    ) AS pending
                FROM guests g
                WHERE g.event_id = :event AND g.host_id IS NULL AND g.reply = :maybe AND g.ask_again = :on AND g.ask_again_on IS NOT NULL
                SQL,
            [
                'type' => AnswerReminder::NAME,
                'prefix' => $event->getId()->toRfc4122() . ':',
                'kind' => NotificationAudienceKind::Guest->value,
                'sent' => NotificationDeliveryStatus::Sent->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'scheduled' => ScheduledNotificationStatus::Pending->value,
                'event' => $event->getId()->toRfc4122(),
                'maybe' => GuestReply::Maybe->value,
                'on' => AskAgain::On->value,
            ],
        );

        return Dict\from_entries(Vec\map(
            Vec\filter($rows, static fn (array $row): bool => AskAgainDates::hasCome($event, Type\string()->coerce($row['day']), $now)),
            static fn (array $row): array => [Type\string()->coerce($row['id']), ['sent' => Type\bool()->coerce($row['sent']), 'pending' => Type\bool()->coerce($row['pending'])]],
        ));
    }

    /** @param ?array{sent: bool, pending: bool} $send */
    public static function notSent(?array $send): bool
    {
        return null !== $send && !$send['sent'] && !$send['pending'];
    }
}
