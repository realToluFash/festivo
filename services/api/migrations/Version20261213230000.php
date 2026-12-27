<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213230000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Who saved a budget template, so a Lead may rename or delete their own (sc-2016); one saved before is saved by nobody.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE budget_templates ADD saved_by_id UUID DEFAULT NULL');
        $this->addSql('ALTER TABLE budget_templates ADD CONSTRAINT FK_BE44D52EC734FB1D FOREIGN KEY (saved_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('CREATE INDEX IDX_BE44D52EC734FB1D ON budget_templates (saved_by_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE budget_templates DROP CONSTRAINT FK_BE44D52EC734FB1D');
        $this->addSql('DROP INDEX IDX_BE44D52EC734FB1D');
        $this->addSql('ALTER TABLE budget_templates DROP saved_by_id');
    }
}
