<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261224140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Lets support record immediate cancellations and notice evidence, and keeps what a payment was bought as, where and when (sc-202823).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE support_cancellations (
                id              UUID NOT NULL,
                organisation_id UUID NOT NULL,
                invoice_id      UUID NOT NULL,
                moved_to_id     UUID DEFAULT NULL,
                record          JSONB NOT NULL,
                created_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_support_cancellation_organisation ON support_cancellations (organisation_id, created_at)');
        $this->addSql('CREATE UNIQUE INDEX uniq_support_cancellation_invoice ON support_cancellations (invoice_id) WHERE (moved_to_id IS NULL)');
        $this->addSql(<<<'SQL'
            CREATE TABLE notice_evidence (
                id              UUID NOT NULL,
                organisation_id UUID NOT NULL,
                invoice_id      UUID NOT NULL,
                kind            VARCHAR(20) NOT NULL,
                on_day          DATE DEFAULT NULL,
                source          TEXT NOT NULL,
                dated           DATE NOT NULL,
                entered_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                agent_name      VARCHAR(255) NOT NULL,
                corrects_id     UUID DEFAULT NULL,
                wrong_because   TEXT DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_notice_evidence_invoice ON notice_evidence (organisation_id, invoice_id, entered_at)');
        $this->addSql('CREATE UNIQUE INDEX uniq_notice_evidence_corrects ON notice_evidence (corrects_id)');
        $this->addSql(<<<'SQL'
            CREATE TABLE payment_adjustments (
                id              UUID NOT NULL,
                invoice_id      UUID NOT NULL,
                cancellation_id UUID DEFAULT NULL,
                adjustment_ref  VARCHAR(255) NOT NULL,
                amount          BIGINT NOT NULL,
                refunded        BOOLEAN NOT NULL,
                answered_at     TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                matched_by_name VARCHAR(255) DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql(<<<'SQL'
            CREATE TABLE subscription_ends (
                subscription_ref VARCHAR(255) NOT NULL,
                ended_at         TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                scheduled        BOOLEAN NOT NULL,
                PRIMARY KEY (subscription_ref)
            )
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE payment_refunds
                ADD cancellation_id UUID DEFAULT NULL,
                ADD matched_by_name VARCHAR(255) DEFAULT NULL
            SQL);
        $this->addSql('CREATE INDEX idx_payment_adjustment_invoice ON payment_adjustments (invoice_id)');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_19DF53F8278E7782 ON payment_adjustments (adjustment_ref)');
        $this->addSql('CREATE INDEX IDX_4A10BA0EBFAF4E02 ON support_cancellations (moved_to_id)');
        $this->addSql('CREATE INDEX IDX_57311CF62989F1FD ON notice_evidence (invoice_id)');
        $this->addSql('CREATE INDEX IDX_19DF53F81C92F001 ON payment_adjustments (cancellation_id)');
        $this->addSql('CREATE INDEX IDX_67AC34331C92F001 ON payment_refunds (cancellation_id)');
        $this->addSql('ALTER TABLE support_cancellations ADD CONSTRAINT FK_4A10BA0E9E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE support_cancellations ADD CONSTRAINT FK_4A10BA0E2989F1FD FOREIGN KEY (invoice_id) REFERENCES invoices (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE support_cancellations ADD CONSTRAINT FK_4A10BA0EBFAF4E02 FOREIGN KEY (moved_to_id) REFERENCES support_cancellations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE notice_evidence ADD CONSTRAINT FK_57311CF69E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE notice_evidence ADD CONSTRAINT FK_57311CF62989F1FD FOREIGN KEY (invoice_id) REFERENCES invoices (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE notice_evidence ADD CONSTRAINT FK_57311CF694B287F FOREIGN KEY (corrects_id) REFERENCES notice_evidence (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE payment_adjustments ADD CONSTRAINT FK_19DF53F82989F1FD FOREIGN KEY (invoice_id) REFERENCES invoices (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE payment_adjustments ADD CONSTRAINT FK_19DF53F81C92F001 FOREIGN KEY (cancellation_id) REFERENCES support_cancellations (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE payment_refunds ADD CONSTRAINT FK_67AC34331C92F001 FOREIGN KEY (cancellation_id) REFERENCES support_cancellations (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql(<<<'SQL'
            ALTER TABLE invoices
                ADD paid_at          TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD origin           VARCHAR(40) DEFAULT NULL,
                ADD purchase_country VARCHAR(2) DEFAULT NULL,
                ADD purchase_zone    VARCHAR(64) DEFAULT NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE invoices i
            SET    purchase_country = a.country_code,
                   purchase_zone    = o.timezone
            FROM   billing_accounts a, organisations o
            WHERE  a.id = i.billing_account_id
              AND  o.id = i.organisation_id
              AND  i.contract = false
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE payment_refunds
                DROP CONSTRAINT FK_67AC34331C92F001,
                DROP cancellation_id,
                DROP matched_by_name
            SQL);
        $this->addSql('DROP TABLE payment_adjustments');
        $this->addSql('DROP TABLE subscription_ends');
        $this->addSql('DROP TABLE notice_evidence');
        $this->addSql('DROP TABLE support_cancellations');
        $this->addSql(<<<'SQL'
            ALTER TABLE invoices
                DROP paid_at,
                DROP origin,
                DROP purchase_country,
                DROP purchase_zone
            SQL);
    }
}
