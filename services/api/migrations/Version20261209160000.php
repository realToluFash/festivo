<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261209160000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Delete guest data after an event: the period and its noticed run per organisation, and the events held back (sc-30194).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE guest_data_retentions (
                id                  UUID NOT NULL,
                organisation_id     UUID NOT NULL,
                period_days         SMALLINT DEFAULT NULL,
                run_at              TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                run_event_ids       JSONB NOT NULL,
                left_enterprise_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                created_at          TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at          TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_guest_data_retention_organisation ON guest_data_retentions (organisation_id)');
        $this->addSql('CREATE INDEX idx_guest_data_retention_run_at ON guest_data_retentions (run_at) WHERE (run_at IS NOT NULL)');
        $this->addSql('ALTER TABLE guest_data_retentions ADD CONSTRAINT FK_6FAEFEA39E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE guest_data_holds (
                id               UUID NOT NULL,
                organisation_id  UUID NOT NULL,
                event_id         UUID NOT NULL,
                held_by_id       UUID DEFAULT NULL,
                held_by_name     VARCHAR(720) NOT NULL,
                held_at          TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                reason           TEXT NOT NULL,
                created_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_guest_data_hold_event ON guest_data_holds (event_id)');
        $this->addSql('CREATE INDEX idx_guest_data_hold_organisation ON guest_data_holds (organisation_id)');
        $this->addSql('CREATE INDEX idx_guest_data_hold_by ON guest_data_holds (held_by_id)');
        $this->addSql('ALTER TABLE guest_data_holds ADD CONSTRAINT FK_F6D20CAB9E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_data_holds ADD CONSTRAINT FK_F6D20CAB71F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_data_holds ADD CONSTRAINT FK_F6D20CAB5EEE5820 FOREIGN KEY (held_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE guest_data_holds');
        $this->addSql('DROP TABLE guest_data_retentions');
    }
}
