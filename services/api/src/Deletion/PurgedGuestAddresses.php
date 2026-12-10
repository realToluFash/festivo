<?php

declare(strict_types=1);

namespace App\Deletion;

use App\Deletion\Interfaces\PurgedRowRemoverInterface;
use App\Enum\NotificationAudienceKind;
use Doctrine\DBAL\Connection;

/** A purged event's or organisation's guests leave no address behind: a delivery names its guest by id, which no foreign key cascades from (sc-30194). The delivery stays, as an erasure keeps it. */
final readonly class PurgedGuestAddresses implements PurgedRowRemoverInterface
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    public function remove(): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
                UPDATE notification_deliveries d
                SET    address = NULL, last_error = NULL
                WHERE  d.recipient_kind = :guest
                  AND  (d.address IS NOT NULL OR d.last_error IS NOT NULL)
                  AND  NOT EXISTS (SELECT 1 FROM guests g WHERE g.id = d.recipient_id)
                SQL,
            ['guest' => NotificationAudienceKind::Guest->value],
        );
    }
}
