<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps the roster entries an accepted account deletion unlinks, so removal can still find them (sc-206806).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql("ALTER TABLE account_deletions ADD roster JSON DEFAULT '[]' NOT NULL");
        $this->addSql('ALTER TABLE account_deletions ALTER roster DROP DEFAULT');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE account_deletions DROP roster');
    }
}
