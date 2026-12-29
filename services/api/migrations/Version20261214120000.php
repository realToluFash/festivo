<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261214120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A support override ending on its date is put in the Audit log once (sc-169216). Nothing is backfilled: one that has already ended on its date is recorded by the next run, at its date.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE support_overrides ADD lapse_recorded BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE support_overrides DROP lapse_recorded');
    }
}
