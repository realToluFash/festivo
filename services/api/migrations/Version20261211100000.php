<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261211100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Every unread count a bell is sent carries a version, so a count delivered late never replaces a newer one (sc-21805).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE SEQUENCE notification_unread_versions
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            DROP SEQUENCE notification_unread_versions
            SQL);
    }
}
