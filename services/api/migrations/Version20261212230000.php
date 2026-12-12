<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212230000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps on each event the host\'s two switches for Before you come: its email, on by default, and its SMS and WhatsApp, off by default (sc-4329).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events ADD before_you_come BOOLEAN DEFAULT true NOT NULL');
        $this->addSql('ALTER TABLE events ADD before_you_come_texts BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events DROP before_you_come_texts');
        $this->addSql('ALTER TABLE events DROP before_you_come');
    }
}
