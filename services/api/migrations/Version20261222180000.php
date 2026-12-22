<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261222180000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A credit pack\'s refunds, reversals and reinstatements take back or return its credits (sc-201663): each of the provider\'s adjustments with its outcome, how many of a pack\'s credits they cover, two more kinds of ledger line, and when a message\'s hold lost its credits.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE credit_pack_adjustments (
                adjustment_ref   VARCHAR(64) NOT NULL,
                transaction_ref  VARCHAR(64) NOT NULL,
                action           VARCHAR(30) NOT NULL,
                reversed         BOOLEAN DEFAULT false NOT NULL,
                currency         VARCHAR(3) NOT NULL,
                total            INT NOT NULL,
                tax              INT NOT NULL,
                paid_currency    VARCHAR(3) NOT NULL,
                paid_total       INT NOT NULL,
                paid_tax         INT NOT NULL,
                occurred_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                returned_total   INT DEFAULT NULL,
                returned_tax     INT DEFAULT NULL,
                applied_at       TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                outcome          VARCHAR(20) DEFAULT NULL,
                credits          INT DEFAULT 0 NOT NULL,
                unrecovered      INT DEFAULT 0 NOT NULL,
                PRIMARY KEY (adjustment_ref)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_credit_pack_adjustment_transaction ON credit_pack_adjustments (transaction_ref)');
        $this->addSql('ALTER TABLE credit_pack_purchases ADD credits_covered INT DEFAULT 0 NOT NULL');
        $this->addSql('ALTER TABLE credit_pack_purchases ADD overlap_unclear BOOLEAN DEFAULT false NOT NULL');
        $this->addSql('ALTER TABLE usage_reservations ADD unfunded_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');

        $this->addSql('ALTER TABLE credit_ledger_entries DROP CONSTRAINT credit_ledger_kind');
        $this->addSql("ALTER TABLE credit_ledger_entries ADD CONSTRAINT credit_ledger_kind CHECK (kind IN ('bought', 'included', 'lapsed', 'used', 'refunded', 'granted', 'moved', 'reversed', 'restored'))");
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE credit_ledger_entries DROP CONSTRAINT credit_ledger_kind');
        $this->addSql("ALTER TABLE credit_ledger_entries ADD CONSTRAINT credit_ledger_kind CHECK (kind IN ('bought', 'included', 'lapsed', 'used', 'refunded', 'granted', 'moved'))");
        $this->addSql('ALTER TABLE usage_reservations DROP unfunded_at');
        $this->addSql('ALTER TABLE credit_pack_purchases DROP overlap_unclear');
        $this->addSql('ALTER TABLE credit_pack_purchases DROP credits_covered');
        $this->addSql('DROP TABLE credit_pack_adjustments');
    }
}
