<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261207150000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Whether a text of a person\'s own link carries their briefing (sc-95657). Every text so far was a bare link, so false.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE staff_link_texts ADD briefing BOOLEAN DEFAULT false NOT NULL');
        $this->addSql('ALTER TABLE staff_link_texts ALTER briefing DROP DEFAULT');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE staff_link_texts DROP briefing');
    }
}
