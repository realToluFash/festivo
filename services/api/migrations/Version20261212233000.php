<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212233000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps an organisation’s saved rooms, each a copy of a plan’s room with nobody in it, named once in the organisation (sc-4718). A new table: no row predates it.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE seating_layouts (
                id              UUID NOT NULL,
                organisation_id UUID NOT NULL,
                name            VARCHAR(320) NOT NULL,
                name_key        VARCHAR(320) NOT NULL,
                room            JSONB NOT NULL,
                tables          INT NOT NULL,
                seats           INT NOT NULL,
                saved_by_id     UUID DEFAULT NULL,
                created_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_seating_layout_name ON seating_layouts (organisation_id, name_key)');
        $this->addSql('CREATE INDEX IDX_A44AD3159E6B1585 ON seating_layouts (organisation_id)');
        $this->addSql('CREATE INDEX IDX_A44AD315C734FB1D ON seating_layouts (saved_by_id)');
        $this->addSql('ALTER TABLE seating_layouts ADD CONSTRAINT FK_A44AD3159E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE seating_layouts ADD CONSTRAINT FK_A44AD315C734FB1D FOREIGN KEY (saved_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE seating_layouts');
    }
}
