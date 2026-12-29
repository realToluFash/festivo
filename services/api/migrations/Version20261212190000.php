<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212190000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Each deletion waits here, ids and times only, until the record a restore replays holds it (sc-156088).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE unsent_deletions (
                id          UUID NOT NULL,
                kind        VARCHAR(20) NOT NULL,
                subject_ids JSONB NOT NULL,
                happened_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                put_back    BOOLEAN NOT NULL,
                deleted_by  UUID DEFAULT NULL,
                removal_id  UUID DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE unsent_deletions');
    }
}
