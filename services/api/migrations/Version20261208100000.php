<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261208100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Budget ceilings (sc-90): the organiser\'s own ceiling for the whole event and for any of the nine categories. No row predates them, so every event starts with no ceiling.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE budget_ceilings (
                id           UUID NOT NULL,
                event_id     UUID NOT NULL,
                category     VARCHAR(16) DEFAULT NULL,
                amount_minor BIGINT NOT NULL,
                created_at   TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at   TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id),
                CONSTRAINT chk_budget_ceiling_category CHECK (category IN ('catering', 'venue', 'flowers', 'photography', 'music', 'transport', 'staffing', 'hire', 'other')),
                CONSTRAINT chk_budget_ceiling_amount CHECK (amount_minor >= 0)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_budget_ceiling_event ON budget_ceilings (event_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_budget_ceiling_whole ON budget_ceilings (event_id) WHERE (category IS NULL)');
        $this->addSql('CREATE UNIQUE INDEX uniq_budget_ceiling_category ON budget_ceilings (event_id, category) WHERE (category IS NOT NULL)');
        $this->addSql('ALTER TABLE budget_ceilings ADD CONSTRAINT FK_BUDGET_CEILING_EVENT FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE budget_ceilings');
    }
}
