<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261224120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps that a notice waited for credits after its hold is over, for the channels a sent message names (sc-203693).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE notification_deliveries ADD waited_for_credits BOOLEAN DEFAULT FALSE NOT NULL');
        $this->addSql(<<<'SQL'
            UPDATE notification_deliveries
            SET    waited_for_credits = TRUE
            WHERE  channel IN ('sms', 'whatsapp')
              AND  (
                       held = 'credits'
                    OR not_sent_reason = 'waited_for_credits'
                    OR (
                           status = 'pending'
                       AND held IS NULL
                       AND last_error IS NULL
                       AND claimed_at IS NOT NULL
                       AND next_attempt_at > claimed_at + INTERVAL '1 minute'
                    )
              )
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE notification_deliveries DROP waited_for_credits');
    }
}
