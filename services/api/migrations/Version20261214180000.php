<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261214180000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keep in-person marks on the event’s Before you come send (sc-172092).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_message_tolds
                ALTER COLUMN message_id DROP NOT NULL,
                ADD before_event_id UUID REFERENCES events (id) ON DELETE CASCADE,
                ADD CONSTRAINT told_has_one_send CHECK (num_nonnulls(message_id, before_event_id) = 1)
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_before_told ON guest_message_tolds (before_event_id, guest_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DELETE FROM guest_message_tolds WHERE before_event_id IS NOT NULL');
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_message_tolds
                DROP COLUMN before_event_id,
                ALTER COLUMN message_id SET NOT NULL
            SQL);
    }
}
