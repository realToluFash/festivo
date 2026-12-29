<?php

declare(strict_types=1);

namespace App\Domain\Messaging\MemberNotices;

use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationChannel;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Psl\Type;

/** A record written before sc-217316, or restored from a backup that holds one. Only the reason changes: a retry and what counts as sent read the rest. */
final readonly class MemberFailureReasonEraser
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
                WHERE  recipient_kind = :member
                  AND  channel = :email
                  AND  last_error NOT IN (:allowed)
                SQL,
            [
                'unspecified' => MemberEmailFailureReason::UNSPECIFIED,
                'member' => NotificationAudienceKind::Member->value,
                'email' => NotificationChannel::Email->value,
                'allowed' => MemberEmailFailureReason::all(),
            ],
            ['allowed' => ArrayParameterType::STRING],
        ));
    }
}
