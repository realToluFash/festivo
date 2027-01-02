<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Lets the fixed retention run erase an event\'s staffing (sc-206777).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE events
                ADD staffing_erased_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD kept_worked_minutes INT DEFAULT NULL
            SQL);
        $this->addSql("ALTER TABLE guest_data_retentions ADD run_staffing_event_ids JSONB DEFAULT '[]' NOT NULL");
        $this->addSql('ALTER TABLE schedule_presses ALTER pressed_by_name DROP NOT NULL');
        $this->addSql('ALTER TABLE payer_parts DROP CONSTRAINT payer_parts_value_positive');
        $this->addSql('ALTER TABLE payer_parts ADD CONSTRAINT payer_parts_value_positive CHECK (value >= 0)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DELETE FROM payer_parts WHERE value = 0');
        $this->addSql('ALTER TABLE payer_parts DROP CONSTRAINT payer_parts_value_positive');
        $this->addSql('ALTER TABLE payer_parts ADD CONSTRAINT payer_parts_value_positive CHECK (value > 0)');
        $this->addSql(<<<'SQL'
            UPDATE schedule_presses
               SET pressed_by_name = ''
             WHERE pressed_by_name IS NULL
            SQL);
        $this->addSql('ALTER TABLE schedule_presses ALTER pressed_by_name SET NOT NULL');
        $this->addSql('ALTER TABLE guest_data_retentions DROP run_staffing_event_ids');
        $this->addSql(<<<'SQL'
            ALTER TABLE events
                DROP staffing_erased_at,
                DROP kept_worked_minutes
            SQL);
    }
}
