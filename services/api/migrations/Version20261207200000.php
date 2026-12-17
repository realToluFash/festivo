<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261207200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps when the tables in no section fell Behind, as one section with no id (sc-4026).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE service_section_behinds ALTER section_id DROP NOT NULL');
        $this->addSql('CREATE UNIQUE INDEX uniq_service_section_behind_no_section ON service_section_behinds (event_id) WHERE (section_id IS NULL)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX uniq_service_section_behind_no_section');
        $this->addSql('DELETE FROM service_section_behinds WHERE section_id IS NULL');
        $this->addSql('ALTER TABLE service_section_behinds ALTER section_id SET NOT NULL');
    }
}
