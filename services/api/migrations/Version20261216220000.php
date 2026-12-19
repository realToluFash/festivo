<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261216220000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Records the item versions saved by each recoverable Floor plan move (sc-5029).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE seating_arrangement_saves (
                id UUID NOT NULL,
                plan_id UUID NOT NULL REFERENCES seating_plans (id) ON DELETE CASCADE,
                saved_by_id UUID DEFAULT NULL REFERENCES users (id) ON DELETE SET NULL,
                token VARCHAR(36) NOT NULL,
                fingerprint VARCHAR(64) NOT NULL,
                versions JSON NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_seating_arrangement_save ON seating_arrangement_saves (plan_id, saved_by_id, token)');
        $this->addSql('CREATE INDEX idx_seating_arrangement_save_plan ON seating_arrangement_saves (plan_id)');
        $this->addSql('CREATE INDEX idx_seating_arrangement_save_user ON seating_arrangement_saves (saved_by_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE seating_arrangement_saves');
    }
}
