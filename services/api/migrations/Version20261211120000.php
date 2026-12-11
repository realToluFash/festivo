<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261211120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Each guest import becomes a run listed for the life of its event, with its file, its counts and its reverse, outliving the accounts of whoever ran or reversed it; its key alone is forgotten after 24 hours (sc-3783). Runs from before have no file and are not listed, so they go.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('DELETE FROM guest_imports');
        $this->addSql('ALTER TABLE guest_imports DROP CONSTRAINT FK_3850295074953CEA');
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_imports
                ADD file_name      VARCHAR(255) NOT NULL,
                ADD rows_read      INT NOT NULL,
                ADD fixed          INT NOT NULL,
                ADD left_out       INT NOT NULL,
                ADD reversed_at    TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD reversed_by_id UUID DEFAULT NULL,
                ADD removal_id     UUID DEFAULT NULL,
                ADD removed        INT DEFAULT NULL,
                ADD kept_arrived   INT DEFAULT NULL,
                ALTER imported_by_id  DROP NOT NULL,
                ALTER idempotency_key DROP NOT NULL,
                ALTER fingerprint     DROP NOT NULL
            SQL);
        $this->addSql('ALTER TABLE guest_imports ADD CONSTRAINT FK_3850295074953CEA FOREIGN KEY (imported_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_imports ADD CONSTRAINT FK_385029506EEF78AB FOREIGN KEY (reversed_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('CREATE INDEX IDX_385029506EEF78AB ON guest_imports (reversed_by_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DELETE FROM guest_imports WHERE imported_by_id IS NULL OR idempotency_key IS NULL');
        $this->addSql('ALTER TABLE guest_imports DROP CONSTRAINT FK_385029506EEF78AB');
        $this->addSql('DROP INDEX IDX_385029506EEF78AB');
        $this->addSql('ALTER TABLE guest_imports DROP CONSTRAINT FK_3850295074953CEA');
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_imports
                DROP file_name,
                DROP rows_read,
                DROP fixed,
                DROP left_out,
                DROP reversed_at,
                DROP reversed_by_id,
                DROP removal_id,
                DROP removed,
                DROP kept_arrived,
                ALTER imported_by_id  SET NOT NULL,
                ALTER idempotency_key SET NOT NULL,
                ALTER fingerprint     SET NOT NULL
            SQL);
        $this->addSql('ALTER TABLE guest_imports ADD CONSTRAINT FK_3850295074953CEA FOREIGN KEY (imported_by_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');
    }
}
