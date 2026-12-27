<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261206190000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'When each usage reservation\'s 24 hours start and when its message went to its channel, so the 24-hour release stops only messages due and not yet handed off (sc-127811).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE usage_reservations ADD due_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE usage_reservations ADD handed_off_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql(<<<'SQL'
            UPDATE usage_reservations r
            SET due_at = r.reserved_at
            WHERE NOT EXISTS (
                SELECT 1 FROM cue_texts t WHERE t.hold = r.id AND t.settled_at IS NULL
            )
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE usage_reservations r
            SET handed_off_at = r.reserved_at
            WHERE r.released_at IS NULL
              AND (
                  EXISTS (SELECT 1 FROM notification_deliveries d WHERE d.usage_reservation_id = r.id AND d.status = 'sent')
                  OR EXISTS (SELECT 1 FROM cue_text_codes c WHERE c.whatsapp_hold = r.id OR c.sms_hold = r.id)
              )
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE usage_reservations DROP handed_off_at');
        $this->addSql('ALTER TABLE usage_reservations DROP due_at');
    }
}
