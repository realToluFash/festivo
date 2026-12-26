<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Invitations;

use App\Enum\AccountMail;
use Doctrine\DBAL\Connection;

/** Run in the transaction that erases an invitation, after it, whatever erased it: no stored email outlives the invitation it carried (sc-207053). */
final readonly class InvitationMailEraser
{
    public function __construct(
        private Connection $connection,
    ) {
    }

    /** Every send of it, a retry still queued included; the deliveries go by the foreign key's cascade. */
    public function eraseOrphaned(): void
    {
        $this->connection->executeStatement(
            <<<'SQL'
                DELETE FROM scheduled_notifications s
                WHERE s.type = :type
                  AND NOT EXISTS (SELECT 1 FROM invitations i WHERE i.id::text = split_part(s.source_id, ':', 1))
                SQL,
            ['type' => AccountMail::Invitation->typeName()],
        );
    }
}
