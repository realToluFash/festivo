<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261208140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A guest’s request for their data: an export kept for its asker, an erasure recorded by ids, and a guest marked erased, with no link once erased (sc-30193).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guests ADD erased_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE guests DROP CONSTRAINT guests_link_only_for_a_guest');
        $this->addSql('ALTER TABLE guests ADD CONSTRAINT guests_link_only_for_a_guest CHECK ((host_id IS NULL AND NOT walk_in AND erased_at IS NULL) = (link_token IS NOT NULL))');
        $this->addSql(<<<'SQL'
            CREATE TABLE guest_data_exports (
                id               UUID NOT NULL,
                organisation_id  UUID NOT NULL,
                asked_by_id      UUID NOT NULL,
                asked_at         TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                start_key        VARCHAR(80) NOT NULL,
                record_ids       JSONB NOT NULL,
                status           VARCHAR(20) NOT NULL,
                attempts         SMALLINT DEFAULT 0 NOT NULL,
                attempted_at     TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                archive_key      VARCHAR(255) DEFAULT NULL,
                ready_at         TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                downloaded_at    TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ended_at         TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                created_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_guest_data_export_asked ON guest_data_exports (organisation_id, asked_by_id, start_key)');
        $this->addSql('CREATE INDEX idx_guest_data_export_asked_by ON guest_data_exports (asked_by_id)');
        $this->addSql("CREATE INDEX idx_guest_data_export_preparing ON guest_data_exports (status) WHERE (status = 'preparing')");
        $this->addSql('CREATE INDEX IDX_8B1495069E6B1585 ON guest_data_exports (organisation_id)');
        $this->addSql('ALTER TABLE guest_data_exports ADD CONSTRAINT FK_8B1495069E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_data_exports ADD CONSTRAINT FK_8B1495064F7A72E4 FOREIGN KEY (asked_by_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql(<<<'SQL'
            CREATE TABLE guest_erasures (
                id               UUID NOT NULL,
                organisation_id  UUID NOT NULL,
                asked_by_id      UUID DEFAULT NULL,
                asked_at         TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                guest_ids        JSONB NOT NULL,
                event_ids        JSONB NOT NULL,
                attempts         SMALLINT DEFAULT 0 NOT NULL,
                finished_at      TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                alerted_at       TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                created_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_guest_erasure_organisation ON guest_erasures (organisation_id)');
        $this->addSql('CREATE INDEX idx_guest_erasure_asked_by ON guest_erasures (asked_by_id)');
        $this->addSql('CREATE INDEX idx_guest_erasure_unfinished ON guest_erasures (asked_at) WHERE (finished_at IS NULL)');
        $this->addSql('ALTER TABLE guest_erasures ADD CONSTRAINT FK_5E3C6DDF9E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_erasures ADD CONSTRAINT FK_5E3C6DDF4F7A72E4 FOREIGN KEY (asked_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE guest_erasures');
        $this->addSql('DROP TABLE guest_data_exports');
        $this->addSql('ALTER TABLE guests DROP CONSTRAINT guests_link_only_for_a_guest');
        $this->addSql('ALTER TABLE guests ADD CONSTRAINT guests_link_only_for_a_guest CHECK ((host_id IS NULL AND NOT walk_in) = (link_token IS NOT NULL))');
        $this->addSql('ALTER TABLE guests DROP erased_at');
    }
}
