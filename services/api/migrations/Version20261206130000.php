<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261206130000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'One billing account pays for several organisations (sc-3944): a join or a Pay separately waiting for its renewal, an account closed once it pays for none, the credits carried with a move, and the organisation each subscription invoice bills.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE billing_account_moves (
                id                  UUID NOT NULL,
                subscription_id     UUID NOT NULL,
                kind                VARCHAR(10) NOT NULL,
                billing_account_id  UUID NOT NULL,
                chosen_from_id      UUID NOT NULL,
                chosen_by           UUID DEFAULT NULL,
                due_at              TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                provider_moved      BOOLEAN DEFAULT false NOT NULL,
                chosen_at           TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id),
                CONSTRAINT billing_account_move_kind CHECK (kind IN ('join', 'leave'))
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_billing_account_move_subscription ON billing_account_moves (subscription_id)');
        $this->addSql('CREATE INDEX idx_billing_account_move_account ON billing_account_moves (billing_account_id)');
        $this->addSql('CREATE INDEX IDX_BED2809B823A6F90 ON billing_account_moves (chosen_from_id)');
        $this->addSql('ALTER TABLE billing_account_moves ADD CONSTRAINT fk_billing_account_move_subscription FOREIGN KEY (subscription_id) REFERENCES subscriptions (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE billing_account_moves ADD CONSTRAINT fk_billing_account_move_account FOREIGN KEY (billing_account_id) REFERENCES billing_accounts (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE billing_account_moves ADD CONSTRAINT fk_billing_account_move_chosen_from FOREIGN KEY (chosen_from_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql('ALTER TABLE billing_accounts ADD closed_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');

        $this->addSql('ALTER TABLE credit_ledger_entries DROP CONSTRAINT credit_ledger_kind');
        $this->addSql("ALTER TABLE credit_ledger_entries ADD CONSTRAINT credit_ledger_kind CHECK (kind IN ('bought', 'included', 'lapsed', 'used', 'refunded', 'granted', 'moved'))");

        // Invoices from before it name no organisation: until now every account paid for one, so a list of them reads as before.
        $this->addSql('ALTER TABLE invoices ADD organisation_id UUID DEFAULT NULL');
        $this->addSql('CREATE INDEX IDX_6A2F2F959E6B1585 ON invoices (organisation_id)');
        $this->addSql('ALTER TABLE invoices ADD CONSTRAINT FK_6A2F2F959E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE invoices DROP CONSTRAINT FK_6A2F2F959E6B1585');
        $this->addSql('ALTER TABLE invoices DROP organisation_id');
        $this->addSql('ALTER TABLE credit_ledger_entries DROP CONSTRAINT credit_ledger_kind');
        $this->addSql("ALTER TABLE credit_ledger_entries ADD CONSTRAINT credit_ledger_kind CHECK (kind IN ('bought', 'included', 'lapsed', 'used', 'refunded', 'granted'))");
        $this->addSql('ALTER TABLE billing_accounts DROP closed_at');
        $this->addSql('DROP TABLE billing_account_moves');
    }
}
