<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212230000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'When Soirely support stopped an organisation\'s messages to guests, staff and clients (sc-156159).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE organisations ADD messages_stopped_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE organisations DROP messages_stopped_at');
    }
}
