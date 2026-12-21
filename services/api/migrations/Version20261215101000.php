<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261215101000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Record when a guest added a phone number for email-only message recovery (sc-3966).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guests ADD COLUMN mobile_added_at TIMESTAMP(3) WITHOUT TIME ZONE DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guests DROP COLUMN mobile_added_at');
    }
}
