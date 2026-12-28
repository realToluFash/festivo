<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213233000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A refund is kept before Paddle is asked for it (sc-166197): when it was kept, the asker\'s Idempotency-Key, a requested refund with no adjustment while Paddle\'s answer is unheard, and Refund not made for one Paddle never held.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE payment_refunds
                ADD requested_at     TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD ask_key          VARCHAR(64) DEFAULT NULL,
                ADD ask_fingerprint  VARCHAR(64) DEFAULT NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE payment_refunds
            SET    requested_at = COALESCE(decided_at, asked_at)
            WHERE  status IN ('requested', 'refunded', 'rejected')
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_payment_refund_ask_key ON payment_refunds (asked_by_id, ask_key) WHERE ask_key IS NOT NULL');
        $this->addSql('CREATE INDEX idx_payment_refund_unheard ON payment_refunds (requested_at) WHERE status = \'requested\' AND adjustment_ref IS NULL');
        $this->addSql('ALTER TABLE payment_refunds DROP CONSTRAINT payment_refund_status');
        $this->addSql("ALTER TABLE payment_refunds ADD CONSTRAINT payment_refund_status CHECK (status IN ('awaiting', 'requested', 'refunded', 'rejected', 'declined', 'withdrawn', 'unmade'))");
        $this->addSql('ALTER TABLE payment_refunds DROP CONSTRAINT payment_refund_asked_of_paddle');
        // A requested refund has its adjustment once Paddle's answer is heard, and none while it is not.
        $this->addSql(<<<'SQL'
            ALTER TABLE payment_refunds ADD CONSTRAINT payment_refund_asked_of_paddle CHECK (
                CASE
                    WHEN status IN ('refunded', 'rejected') THEN adjustment_ref IS NOT NULL
                    WHEN status = 'requested'               THEN requested_at IS NOT NULL
                    ELSE adjustment_ref IS NULL
                END
            )
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql("DELETE FROM payment_refunds WHERE status = 'unmade' OR (status = 'requested' AND adjustment_ref IS NULL)");
        $this->addSql('ALTER TABLE payment_refunds DROP CONSTRAINT payment_refund_asked_of_paddle');
        $this->addSql("ALTER TABLE payment_refunds ADD CONSTRAINT payment_refund_asked_of_paddle CHECK ((adjustment_ref IS NULL) = (status IN ('awaiting', 'declined', 'withdrawn')))");
        $this->addSql('ALTER TABLE payment_refunds DROP CONSTRAINT payment_refund_status');
        $this->addSql("ALTER TABLE payment_refunds ADD CONSTRAINT payment_refund_status CHECK (status IN ('awaiting', 'requested', 'refunded', 'rejected', 'declined', 'withdrawn'))");
        $this->addSql('DROP INDEX uniq_payment_refund_ask_key');
        $this->addSql('DROP INDEX idx_payment_refund_unheard');
        $this->addSql(<<<'SQL'
            ALTER TABLE payment_refunds
                DROP requested_at,
                DROP ask_key,
                DROP ask_fingerprint
            SQL);
    }
}
