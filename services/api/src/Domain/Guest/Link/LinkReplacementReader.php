<?php

declare(strict_types=1);

namespace App\Domain\Guest\Link;

use App\Domain\Messaging\ChangeNotices\ChangeLine;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Entity\Guest;
use App\Enum\GuestMessageKind;
use App\Enum\NotificationDeliveryStatus;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Psl\Type;

final readonly class LinkReplacementReader
{
    public function __construct(private Connection $connection)
    {
    }

    /** @return ?array{at: string, notice: 'unsent'|'pending'|'sent'|'notSent'|'unknown'} */
    public function of(Guest $guest): ?array
    {
        $row = $this->connection->fetchAssociative(
            <<<'SQL'
                WITH replacement AS (
                    SELECT id, occurred_at, jsonb_exists(changes::jsonb, :tracked) AS tracked
                    FROM audit_entries
                    WHERE subject_id = :guest AND subject_type = 'Guest' AND action = :replacement
                    ORDER BY occurred_at DESC, id DESC
                    LIMIT 1
                )
                SELECT replacement.occurred_at, (
                    SELECT CASE
                        WHEN BOOL_OR(d.status = :sent) THEN 'sent'
                        WHEN BOOL_OR(d.status = :pending) THEN 'pending'
                        WHEN COUNT(m.id) > 0 THEN 'notSent'
                        WHEN replacement.tracked OR EXISTS (
                            SELECT 1
                            FROM guest_pending_notices n
                            WHERE n.event_id = :event AND n.guest_id = :guest AND n.kind = :link
                        ) THEN 'unsent'
                        ELSE 'unknown'
                    END
                    FROM guest_messages m
                    LEFT JOIN notification_deliveries d
                        ON d.source_id = m.id::text AND d.type = :delivery AND d.recipient_id = :guest
                    WHERE m.event_id = :event AND m.kind = :change
                        AND EXISTS (
                            SELECT 1
                            FROM jsonb_array_elements(m.change_details -> CAST(:guest AS text)) AS line
                            WHERE line ->> 'kind' = :link
                                AND (line ->> 'detail' = replacement.id::text
                                    OR (NOT replacement.tracked AND line ->> 'detail' IS NULL
                                        AND m.created_at > replacement.occurred_at))
                        )
                ) AS notice
                FROM replacement
                SQL,
            [
                'tracked' => InvitationLinks::TRACKED_NOTICE,
                'guest' => $guest->getId()->toRfc4122(),
                'replacement' => InvitationLinks::REPLACED,
                'sent' => NotificationDeliveryStatus::Sent->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'delivery' => GuestMessageNotice::NAME,
                'event' => $guest->getEvent()->getId()->toRfc4122(),
                'change' => GuestMessageKind::Change->value,
                'link' => ChangeLine::LINK,
            ],
        );

        if (false === $row) {
            return null;
        }

        return [
            'at' => new DateTimeImmutable(Type\string()->coerce($row['occurred_at']), new DateTimeZone('UTC'))->format(\DATE_ATOM),
            'notice' => Type\union(Type\literal_scalar('unsent'), Type\literal_scalar('pending'), Type\literal_scalar('sent'), Type\literal_scalar('notSent'), Type\literal_scalar('unknown'))->coerce($row['notice']),
        ];
    }
}
