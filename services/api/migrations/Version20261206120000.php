<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261206120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Credits by ledger (sc-3932): each change to a billing account\'s credits is a line never edited, the balance their sum; each organisation\'s included credits a month, and the packs it buys through the provider, with the three packs in a new unit costs version.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE credit_ledger_entries (
                id                  UUID NOT NULL,
                billing_account_id  UUID NOT NULL,
                organisation_id     UUID DEFAULT NULL,
                kind                VARCHAR(20) NOT NULL,
                credits             INT NOT NULL,
                reference           VARCHAR(255) NOT NULL,
                occurred_at         TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_credit_ledger_reference ON credit_ledger_entries (kind, reference)');
        $this->addSql('CREATE INDEX idx_credit_ledger_account ON credit_ledger_entries (billing_account_id, occurred_at)');
        $this->addSql('CREATE INDEX idx_credit_ledger_organisation ON credit_ledger_entries (organisation_id)');
        // The ledger goes with its account and outlives an organisation in a pooled one, so the line keeps the id of whichever organisation sent, with no key on it.
        $this->addSql('ALTER TABLE credit_ledger_entries ADD CONSTRAINT fk_credit_ledger_account FOREIGN KEY (billing_account_id) REFERENCES billing_accounts (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql("ALTER TABLE credit_ledger_entries ADD CONSTRAINT credit_ledger_kind CHECK (kind IN ('bought', 'included', 'lapsed', 'used', 'refunded', 'granted'))");

        // A balance from before the ledger opens it, so the sum stays what the account held.
        $this->addSql(<<<'SQL'
            INSERT INTO credit_ledger_entries (id, billing_account_id, organisation_id, kind, credits, reference, occurred_at)
            SELECT gen_random_uuid(), id, NULL, 'granted', credit_balance, 'opening/' || id, NOW()
            FROM billing_accounts
            WHERE credit_balance <> 0
            SQL);

        $this->addSql(<<<'SQL'
            CREATE FUNCTION credit_ledger_unchanged() RETURNS trigger AS $$
            BEGIN
                IF TG_OP = 'DELETE' AND NOT EXISTS (SELECT 1 FROM billing_accounts WHERE id = OLD.billing_account_id) THEN
                    RETURN OLD;
                END IF;
                RAISE EXCEPTION 'A credit ledger line is never edited or deleted: write another (sc-3932).';
            END $$ LANGUAGE plpgsql
            SQL);
        $this->addSql(<<<'SQL'
            CREATE TRIGGER credit_ledger_unchanged
            BEFORE UPDATE OR DELETE ON credit_ledger_entries
            FOR EACH ROW EXECUTE FUNCTION credit_ledger_unchanged()
            SQL);
        $this->addSql(<<<'SQL'
            CREATE FUNCTION credit_ledger_summed() RETURNS trigger AS $$
            BEGIN
                UPDATE billing_accounts SET credit_balance = credit_balance + NEW.credits WHERE id = NEW.billing_account_id;
                RETURN NEW;
            END $$ LANGUAGE plpgsql
            SQL);
        $this->addSql(<<<'SQL'
            CREATE TRIGGER credit_ledger_summed
            AFTER INSERT ON credit_ledger_entries
            FOR EACH ROW EXECUTE FUNCTION credit_ledger_summed()
            SQL);

        $this->addSql(<<<'SQL'
            CREATE TABLE included_credit_grants (
                id                  UUID NOT NULL,
                billing_account_id  UUID NOT NULL,
                organisation_id     UUID NOT NULL,
                period_start        TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                period_end          TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                amount              INT NOT NULL,
                used                INT DEFAULT 0 NOT NULL,
                lapsed_at           TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_included_credit_grant ON included_credit_grants (organisation_id, period_start)');
        $this->addSql('CREATE INDEX idx_included_credit_grant_open ON included_credit_grants (billing_account_id, period_end) WHERE lapsed_at IS NULL');
        $this->addSql('ALTER TABLE included_credit_grants ADD CONSTRAINT fk_included_credit_grant_account FOREIGN KEY (billing_account_id) REFERENCES billing_accounts (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE included_credit_grants ADD CONSTRAINT fk_included_credit_grant_organisation FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE included_credit_grants ADD CONSTRAINT included_credit_grant_used CHECK (used >= 0 AND used <= amount)');

        $this->addSql(<<<'SQL'
            CREATE TABLE credit_pack_purchases (
                transaction_ref     VARCHAR(64) NOT NULL,
                billing_account_id  UUID NOT NULL,
                organisation_id     UUID NOT NULL,
                opened_by_id        UUID DEFAULT NULL,
                credits             INT NOT NULL,
                opened_at           TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                paid_at             TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                failed_at           TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (transaction_ref)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_credit_pack_purchase_organisation ON credit_pack_purchases (organisation_id)');
        $this->addSql('ALTER TABLE credit_pack_purchases ADD CONSTRAINT fk_credit_pack_purchase_account FOREIGN KEY (billing_account_id) REFERENCES billing_accounts (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE credit_pack_purchases ADD CONSTRAINT fk_credit_pack_purchase_organisation FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE credit_pack_purchases ADD CONSTRAINT fk_credit_pack_purchase_opened_by FOREIGN KEY (opened_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        // The packs of sc-3928's catalogue, priced in every billing currency, on the unit costs now in force and from the same moment, since nothing else in it changes: published after it, it answers in its place.
        $this->addSql(<<<'SQL'
            INSERT INTO catalogue_versions (id, part, name, terms, note, published_by, published_at, effective_from)
            SELECT gen_random_uuid(),
                   'unit_costs',
                   '2026-12-06',
                   terms || '{
                       "packs": [
                           {"credits": 1000,  "prices": {"USD": 1000,  "EUR": 1100,  "GBP": 900}},
                           {"credits": 5000,  "prices": {"USD": 4500,  "EUR": 5000,  "GBP": 4000}},
                           {"credits": 20000, "prices": {"USD": 16000, "EUR": 18000, "GBP": 14500}}
                       ]
                   }'::jsonb,
                   'The three credit packs of sc-3928''s catalogue, sold from sc-3932: 1,000, 5,000 and 20,000 credits. Every unit cost is as in ' || name || '.',
                   'sc-3932',
                   NOW(),
                   effective_from
            FROM catalogue_versions
            WHERE part = 'unit_costs' AND effective_from <= NOW()
            ORDER BY effective_from DESC, published_at DESC
            LIMIT 1
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE credit_pack_purchases');
        $this->addSql('DROP TABLE included_credit_grants');
        $this->addSql('DROP TABLE credit_ledger_entries');
        $this->addSql('DROP FUNCTION credit_ledger_summed()');
        $this->addSql('DROP FUNCTION credit_ledger_unchanged()');
    }
}
