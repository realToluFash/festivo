<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261130180000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A host\'s message can wait ten seconds or until a chosen time, be edited, cancelled or never go, and keeps the channels it is resolved on when it goes (sc-3963).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_messages
                ADD channels          JSONB DEFAULT '["email"]' NOT NULL,
                ADD without_channels  JSONB DEFAULT '[]' NOT NULL,
                ADD goes              VARCHAR(10) DEFAULT 'now' NOT NULL,
                ADD goes_at           TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD went_at           TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD outcome           VARCHAR(20) DEFAULT NULL,
                ADD outcome_at        TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD cancelled_by_id   UUID DEFAULT NULL,
                ADD cancelled_by_name VARCHAR(255) DEFAULT NULL,
                ADD went_check        JSONB DEFAULT NULL,
                ADD version           INT DEFAULT 1 NOT NULL,
                ADD changed_by_name   VARCHAR(255) DEFAULT NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE guest_messages m
            SET    went_at  = m.created_at,
                   channels = COALESCE((
                       SELECT jsonb_agg(DISTINCT d.channel)
                       FROM   notification_deliveries d
                       WHERE  d.source_id = m.id::text
                         AND  d.channel IN ('email', 'sms', 'whatsapp')
                   ), '["email"]')
            SQL);
        $this->addSql('ALTER TABLE guest_messages ADD CONSTRAINT FK_A428D6E9187B2D12 FOREIGN KEY (cancelled_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('CREATE INDEX IDX_A428D6E9187B2D12 ON guest_messages (cancelled_by_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_messages
                DROP channels,
                DROP without_channels,
                DROP goes,
                DROP goes_at,
                DROP went_at,
                DROP outcome,
                DROP outcome_at,
                DROP cancelled_by_id,
                DROP cancelled_by_name,
                DROP went_check,
                DROP version,
                DROP changed_by_name
            SQL);
    }
}
