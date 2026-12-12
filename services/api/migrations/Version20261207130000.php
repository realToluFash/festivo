<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261207130000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return "A template's markups, for the whole budget or one category, as an event's (sc-96).";
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE budget_template_markups (
                id            UUID NOT NULL,
                template_id   UUID NOT NULL,
                category      VARCHAR(16) DEFAULT NULL,
                markup_tenths INT NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_budget_template_markup_template ON budget_template_markups (template_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_budget_template_markup_template ON budget_template_markups (template_id) WHERE (category IS NULL)');
        $this->addSql('CREATE UNIQUE INDEX uniq_budget_template_markup_category ON budget_template_markups (template_id, category) WHERE (category IS NOT NULL)');
        $this->addSql('ALTER TABLE budget_template_markups ADD CONSTRAINT FK_BUDGET_TEMPLATE_MARKUPS_TEMPLATE FOREIGN KEY (template_id) REFERENCES budget_templates (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE budget_template_markups');
    }
}
