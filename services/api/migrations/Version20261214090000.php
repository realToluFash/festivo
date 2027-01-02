<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261214090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A budget line can take its cost from the menu (sc-163895): a sixth basis with no price, as staff time has none, held once on a budget still in use. No line has it yet, so nothing is backfilled.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE budget_lines
              DROP CONSTRAINT budget_lines_basis,
              DROP CONSTRAINT budget_lines_price_on_priced_basis
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE budget_lines
              ADD CONSTRAINT budget_lines_basis CHECK (basis IN ('per_head', 'per_table', 'per_staff_hour', 'per_day', 'fixed', 'from_menu')),
              ADD CONSTRAINT budget_lines_price_on_priced_basis CHECK (currency_changed OR (basis IN ('per_staff_hour', 'from_menu')) = (price_minor IS NULL))
            SQL);
        $this->addSql(<<<'SQL'
            CREATE UNIQUE INDEX uniq_budget_menu_line ON budget_lines (event_id)
             WHERE (basis = 'from_menu' AND removed_at IS NULL)
            SQL);
        $this->addSql('ALTER TABLE budget_template_lines DROP CONSTRAINT budget_template_lines_price_on_priced_basis');
        $this->addSql(<<<'SQL'
            ALTER TABLE budget_template_lines
              ADD CONSTRAINT budget_template_lines_price_on_priced_basis CHECK ((basis IN ('per_staff_hour', 'from_menu')) = (price_minor IS NULL))
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql("DELETE FROM budget_template_lines WHERE basis = 'from_menu'");
        $this->addSql("DELETE FROM budget_lines WHERE basis = 'from_menu'");
        $this->addSql('ALTER TABLE budget_template_lines DROP CONSTRAINT budget_template_lines_price_on_priced_basis');
        $this->addSql("ALTER TABLE budget_template_lines ADD CONSTRAINT budget_template_lines_price_on_priced_basis CHECK ((basis = 'per_staff_hour') = (price_minor IS NULL))");
        $this->addSql('DROP INDEX uniq_budget_menu_line');
        $this->addSql(<<<'SQL'
            ALTER TABLE budget_lines
              DROP CONSTRAINT budget_lines_basis,
              DROP CONSTRAINT budget_lines_price_on_priced_basis
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE budget_lines
              ADD CONSTRAINT budget_lines_basis CHECK (basis IN ('per_head', 'per_table', 'per_staff_hour', 'per_day', 'fixed')),
              ADD CONSTRAINT budget_lines_price_on_priced_basis CHECK (currency_changed OR (basis = 'per_staff_hour') = (price_minor IS NULL))
            SQL);
    }
}
