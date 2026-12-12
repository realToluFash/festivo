<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261207125000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Budget templates and their costs, a name unique in its organisation ignoring case (sc-96).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE budget_templates (
                id              UUID NOT NULL,
                organisation_id UUID NOT NULL,
                name            VARCHAR(320) NOT NULL,
                type            VARCHAR(20) NOT NULL,
                currency        VARCHAR(3) NOT NULL,
                created_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_budget_template_organisation ON budget_templates (organisation_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_budget_template_name ON budget_templates (organisation_id, LOWER(name))');
        $this->addSql('ALTER TABLE budget_templates ADD CONSTRAINT FK_BUDGET_TEMPLATES_ORGANISATION FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql(<<<'SQL'
            CREATE TABLE budget_template_lines (
                id                 UUID NOT NULL,
                template_id        UUID NOT NULL,
                label              VARCHAR(400) NOT NULL,
                category           VARCHAR(16) NOT NULL,
                basis              VARCHAR(16) NOT NULL,
                price_minor        BIGINT DEFAULT NULL,
                markup_tenths      INT DEFAULT NULL,
                client_price_minor BIGINT DEFAULT NULL,
                PRIMARY KEY (id),
                CONSTRAINT budget_template_lines_price_on_priced_basis CHECK ((basis = 'per_staff_hour') = (price_minor IS NULL)),
                CONSTRAINT budget_template_lines_one_charge CHECK (markup_tenths IS NULL OR client_price_minor IS NULL)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_budget_template_line_template ON budget_template_lines (template_id)');
        $this->addSql('ALTER TABLE budget_template_lines ADD CONSTRAINT FK_BUDGET_TEMPLATE_LINES_TEMPLATE FOREIGN KEY (template_id) REFERENCES budget_templates (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE budget_template_lines');
        $this->addSql('DROP TABLE budget_templates');
    }
}
