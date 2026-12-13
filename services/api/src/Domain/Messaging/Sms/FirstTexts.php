<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Sms;

use App\Enum\NotificationChannel;
use App\Enum\NotificationDeliveryStatus;
use Doctrine\DBAL\Connection;
use Symfony\Component\Uid\Uuid;

/** Whether no text from an organisation has yet gone to a number, so the one going now ends with how to stop them (sc-3946, sc-139678): a text waiting or held has not gone, and a text is rendered as it goes. */
final readonly class FirstTexts
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    public function isFirst(Uuid $organisation, string $number): bool
    {
        return false === $this->connection->fetchOne(
            <<<'SQL'
                SELECT 1
                FROM notification_deliveries d
                JOIN events e ON e.id = d.event_id
                WHERE d.channel = :sms AND d.address = :number AND d.status = :sent AND e.organisation_id = :organisation
                LIMIT 1
                SQL,
            [
                'sms' => NotificationChannel::Sms->value,
                'number' => $number,
                'sent' => NotificationDeliveryStatus::Sent->value,
                'organisation' => $organisation->toRfc4122(),
            ],
        );
    }
}
