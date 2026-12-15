<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213220000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Adds a host\'s Invited as a household (sc-5223): off for every guest listed before it, so nothing is migrated and no reply or count changes.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guests ADD invited_as_household BOOLEAN DEFAULT false NOT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guests DROP invited_as_household');
    }
}
