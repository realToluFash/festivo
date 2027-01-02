<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261206100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Each guest import that created its guests, by its Idempotency-Key, with its answer, so a host who tries again after a lost answer creates nobody twice (sc-127254).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE guest_imports (
                id              UUID NOT NULL,
                event_id        UUID NOT NULL,
                imported_by_id  UUID NOT NULL,
                idempotency_key VARCHAR(255) NOT NULL,
                fingerprint     VARCHAR(64) NOT NULL,
                imported_at     TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                created         JSON NOT NULL,
                updated         INT NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_guest_import_key ON guest_imports (event_id, imported_by_id, idempotency_key)');
        $this->addSql('CREATE INDEX IDX_3850295071F7E88B ON guest_imports (event_id)');
        $this->addSql('CREATE INDEX IDX_3850295074953CEA ON guest_imports (imported_by_id)');
        $this->addSql('ALTER TABLE guest_imports ADD CONSTRAINT FK_3850295071F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_imports ADD CONSTRAINT FK_3850295074953CEA FOREIGN KEY (imported_by_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE guest_imports');
    }
}
