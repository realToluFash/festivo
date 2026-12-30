<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Mail;

use App\Enum\NotificationChannel;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Type;

/** A record written before sc-217316 or sc-220698, or restored from a backup that holds one. Only the reason changes: a retry and what counts as sent read the rest. */
final readonly class EmailFailureReasonEraser
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    public function erase(): int
    {
        return Type\int()->coerce($this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries
                SET    last_error = :unspecified
                WHERE  recipient_kind IN (:kinds)
                  AND  channel = :email
                  AND  last_error NOT IN (:allowed)
                SQL,
            [
                'unspecified' => EmailFailureReason::UNSPECIFIED,
                'kinds' => EmailFailureReason::recipientKinds(),
                'email' => NotificationChannel::Email->value,
                'allowed' => EmailFailureReason::all(),
            ],
            ['kinds' => ArrayParameterType::STRING, 'allowed' => ArrayParameterType::STRING],
        ));
    }
}
