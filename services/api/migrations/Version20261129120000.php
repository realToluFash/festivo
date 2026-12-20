<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261129120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'The host\'s switch for Reminders to answer, on for every event (sc-3974).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events ADD answer_reminders BOOLEAN DEFAULT true NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events DROP COLUMN answer_reminders');
    }
}
