<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Credits;

use App\Domain\Messaging\GuestMessages\GuestReach;
use App\Domain\Messaging\Interfaces\BeforeYouComeNoticeInterface;
use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\NotificationHold;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Types\Types;
use Psl\Str;
use Psr\Clock\ClockInterface;

final readonly class ReleaseHeldForCredits
{
    public function __construct(
        private Connection $connection,
        private ClockInterface $clock,
    ) {
    }

    /** @param list<string> $organisations */
    public function releaseForOrganisations(array $organisations): void
    {
        // Release every eligible hold. Before you come texts reuse their event's slot IDs
        // to preserve their place among other deliveries when timestamps tie (sc-4329).
        $this->connection->executeStatement(
            Str\format(<<<'SQL'
                WITH held AS (
                    SELECT d.id, d.event_id, d.recipient_id, d.created_at, d.next_attempt_at,
                           d.event_id IS NOT NULL AND d.type = :before AND d.channel IN (:texts) AS before_text
                    FROM notification_deliveries d
                    JOIN scheduled_notifications s ON s.id = d.scheduled_notification_id
                    LEFT JOIN events e ON e.id = s.event_id
                    WHERE d.held = :credits AND d.status = :pending
                      AND (d.claimed_until IS NULL OR d.claimed_until < :now)
                      AND COALESCE(s.organisation_id, e.organisation_id) IN (:organisations)
                    FOR UPDATE OF d
                ),
                ranked AS (
                    SELECT h.id, h.event_id, h.created_at,
                           ROW_NUMBER() OVER (PARTITION BY h.event_id ORDER BY h.created_at, h.id) AS slot,
                           ROW_NUMBER() OVER (
                               PARTITION BY h.event_id
                               ORDER BY %s, h.created_at, h.id
                           ) AS send_order
                    FROM held h
                    LEFT JOIN guests g ON g.id = h.recipient_id
                    WHERE h.before_text
                ),
                releases AS (
                    SELECT r.id, slot.created_at AS next_attempt_at, slot.id AS slot_id
                    FROM ranked r
                    JOIN ranked slot ON slot.event_id = r.event_id AND slot.slot = r.send_order
                    UNION ALL
                    SELECT id, LEAST(next_attempt_at, created_at), NULL
                    FROM held
                    WHERE NOT before_text
                )
                UPDATE notification_deliveries d
                SET next_attempt_at = releases.next_attempt_at, credit_release_slot_id = releases.slot_id
                FROM releases
                WHERE d.id = releases.id
                SQL, GuestReach::BEFORE_YOU_COME_TEXT_ORDER),
            [
                'before' => BeforeYouComeNoticeInterface::TYPE,
                'texts' => [NotificationChannel::Sms->value, NotificationChannel::WhatsApp->value],
                'credits' => NotificationHold::Credits->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'now' => $this->clock->now(),
                'organisations' => $organisations,
            ],
            ['texts' => ArrayParameterType::STRING, 'now' => Types::DATETIME_IMMUTABLE, 'organisations' => ArrayParameterType::STRING],
        );
    }
}
