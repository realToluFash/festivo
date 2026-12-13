<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213210000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Support refunds a payment through Paddle (sc-147456): each refund asked, one in flight per payment, what Paddle has refunded of each invoice, and the catalogue\'s USD 100 above which a refund waits for a second agent, in a new unit costs version.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE payment_refunds (
                id                  UUID NOT NULL,
                billing_account_id  UUID NOT NULL,
                invoice_id          UUID NOT NULL,
                organisation_id     UUID DEFAULT NULL,
                amount              BIGINT NOT NULL,
                currency            VARCHAR(3) NOT NULL,
                full_refund         BOOLEAN NOT NULL,
                usd_cents           BIGINT DEFAULT NULL,
                rate_day            DATE DEFAULT NULL,
                reason              TEXT NOT NULL,
                status              VARCHAR(20) NOT NULL,
                adjustment_ref      VARCHAR(255) DEFAULT NULL,
                asked_by_id         UUID DEFAULT NULL,
                asked_by_name       VARCHAR(255) NOT NULL,
                asked_at            TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                decided_by_id       UUID DEFAULT NULL,
                decided_by_name     VARCHAR(255) DEFAULT NULL,
                decided_at          TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                declined_because    TEXT DEFAULT NULL,
                settled_at          TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_payment_refund_account ON payment_refunds (billing_account_id, status)');
        $this->addSql('CREATE INDEX idx_payment_refund_invoice ON payment_refunds (invoice_id, asked_at)');
        $this->addSql('CREATE INDEX idx_payment_refund_asked_by ON payment_refunds (asked_by_id)');
        $this->addSql('CREATE INDEX idx_payment_refund_decided_by ON payment_refunds (decided_by_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_payment_refund_adjustment ON payment_refunds (adjustment_ref)');
        // One refund in flight per payment (Decided, 11 Dec): two agents asking at once cannot both be saved.
        $this->addSql("CREATE UNIQUE INDEX uniq_payment_refund_in_flight ON payment_refunds (invoice_id) WHERE status IN ('awaiting', 'requested')");
        $this->addSql('ALTER TABLE payment_refunds ADD CONSTRAINT fk_payment_refund_account FOREIGN KEY (billing_account_id) REFERENCES billing_accounts (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE payment_refunds ADD CONSTRAINT fk_payment_refund_invoice FOREIGN KEY (invoice_id) REFERENCES invoices (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE payment_refunds ADD CONSTRAINT fk_payment_refund_asked_by FOREIGN KEY (asked_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE payment_refunds ADD CONSTRAINT fk_payment_refund_decided_by FOREIGN KEY (decided_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql("ALTER TABLE payment_refunds ADD CONSTRAINT payment_refund_status CHECK (status IN ('awaiting', 'requested', 'refunded', 'rejected', 'declined', 'withdrawn'))");
        $this->addSql('ALTER TABLE payment_refunds ADD CONSTRAINT payment_refund_amount CHECK (amount >= 1)');
        $this->addSql("ALTER TABLE payment_refunds ADD CONSTRAINT payment_refund_asked_of_paddle CHECK ((adjustment_ref IS NULL) = (status IN ('awaiting', 'declined', 'withdrawn')))");

        $this->addSql('ALTER TABLE invoices ADD refunded BIGINT DEFAULT 0 NOT NULL');
        $this->addSql(<<<'SQL'
            UPDATE invoices
            SET    refunded = total
            WHERE  status = 'refunded'
            SQL);

        // The owner's USD 100 (19 Oct, on bm's memo #4131), in US cents, on the unit costs now in force and from the same moment. Published a second after them, so the two never tie.
        $this->addSql(<<<'SQL'
            INSERT INTO catalogue_versions (id, part, name, terms, note, published_by, published_at, effective_from)
            SELECT gen_random_uuid(),
                   'unit_costs',
                   '2026-12-13 refunds',
                   terms || '{"refund_approval_above_usd_cents": 10000}'::jsonb,
                   'A refund by support of more than USD 100, a euro or pound one at the day''s ECB rate, waits for a second agent (sc-147456). Every unit cost is as in ' || name || '.',
                   'sc-147456',
                   GREATEST(NOW(), published_at + INTERVAL '1 second'),
                   effective_from
            FROM catalogue_versions
            WHERE part = 'unit_costs' AND effective_from <= NOW()
            ORDER BY effective_from DESC, published_at DESC
            LIMIT 1
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql("DELETE FROM catalogue_versions WHERE part = 'unit_costs' AND published_by = 'sc-147456'");
        $this->addSql('ALTER TABLE invoices DROP refunded');
        $this->addSql('DROP TABLE payment_refunds');
    }
}
