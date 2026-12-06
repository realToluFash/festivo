<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Sms;

use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use Doctrine\DBAL\Connection;
use Symfony\Component\Uid\Uuid;

/** Whether a text is the organisation's first to a number, which ends with how to stop them (sc-3946): any text it sent counts, and of those still waiting only the ones queued before this one, or any for a message not queued yet. */
final readonly class FirstTexts
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    /** @param ?string $source the message's source id, null while it is not queued yet */
    public function isFirst(Uuid $organisation, string $number, string $type, ?string $source, Uuid $recipient): bool
    {
        return false === $this->connection->fetchOne(
            <<<'SQL'
                SELECT 1
                FROM notification_deliveries d
                JOIN events e ON e.id = d.event_id
                LEFT JOIN notification_deliveries own
                    ON own.type = :type AND own.source_id = :source AND own.recipient_kind = d.recipient_kind AND own.recipient_id = :recipient AND own.channel = d.channel
                WHERE d.channel = :sms AND d.address = :number AND e.organisation_id = :organisation
                    AND (d.status = :sent OR (d.status = :pending AND (CAST(:unsent AS boolean) OR (own.id IS NOT NULL AND (d.created_at, d.id) < (own.created_at, own.id)))))
                LIMIT 1
                SQL,
            [
                'sms' => NotificationChannel::Sms->value,
                'number' => $number,
                'sent' => NotificationDeliveryStatus::Sent->value,
                'pending' => NotificationDeliveryStatus::Pending->value,
                'organisation' => $organisation->toRfc4122(),
                'type' => $type,
                'source' => $source ?? '00000000-0000-0000-0000-000000000000',
                'unsent' => null === $source ? 'true' : 'false',
                'recipient' => $recipient->toRfc4122(),
            ],
        );
    }
}
