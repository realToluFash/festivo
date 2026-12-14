<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261202164603 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'When each section of the room fell Behind, kept while it stays Behind so its alert keeps its place (sc-4026).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE service_section_behinds (
                id         UUID NOT NULL,
                event_id   UUID NOT NULL,
                section_id UUID NOT NULL,
                since      TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX UNIQ_4C824DBAD823E37A ON service_section_behinds (section_id)');
        $this->addSql('CREATE INDEX IDX_4C824DBA71F7E88B ON service_section_behinds (event_id)');
        $this->addSql('ALTER TABLE service_section_behinds ADD CONSTRAINT FK_4C824DBA71F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_section_behinds ADD CONSTRAINT FK_4C824DBAD823E37A FOREIGN KEY (section_id) REFERENCES seating_sections (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE service_section_behinds');
    }
}
