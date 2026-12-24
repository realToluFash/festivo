<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213170000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Support corrects credits (sc-147455): each grant or credit back support makes, applied at once or waiting for a second agent, and the catalogue\'s amount above which one waits, in a new unit costs version.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE credit_corrections (
                id                  UUID NOT NULL,
                billing_account_id  UUID NOT NULL,
                organisation_id     UUID DEFAULT NULL,
                kind                VARCHAR(20) NOT NULL,
                credits             INT NOT NULL,
                channel             VARCHAR(20) DEFAULT NULL,
                line_date           DATE DEFAULT NULL,
                line_units          INT DEFAULT NULL,
                reason              TEXT NOT NULL,
                status              VARCHAR(20) NOT NULL,
                asked_by_id         UUID DEFAULT NULL,
                asked_by_name       VARCHAR(255) NOT NULL,
                asked_at            TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                decided_by_id       UUID DEFAULT NULL,
                decided_by_name     VARCHAR(255) DEFAULT NULL,
                decided_at          TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                declined_because    TEXT DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_credit_correction_account ON credit_corrections (billing_account_id, status)');
        $this->addSql('CREATE INDEX idx_credit_correction_line ON credit_corrections (billing_account_id, channel, line_date)');
        $this->addSql('CREATE INDEX idx_credit_correction_asked_by ON credit_corrections (asked_by_id)');
        $this->addSql('CREATE INDEX idx_credit_correction_decided_by ON credit_corrections (decided_by_id)');
        $this->addSql('ALTER TABLE credit_corrections ADD CONSTRAINT fk_credit_correction_account FOREIGN KEY (billing_account_id) REFERENCES billing_accounts (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE credit_corrections ADD CONSTRAINT fk_credit_correction_asked_by FOREIGN KEY (asked_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE credit_corrections ADD CONSTRAINT fk_credit_correction_decided_by FOREIGN KEY (decided_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql("ALTER TABLE credit_corrections ADD CONSTRAINT credit_correction_kind CHECK (kind IN ('grant', 'credit_back'))");
        $this->addSql("ALTER TABLE credit_corrections ADD CONSTRAINT credit_correction_status CHECK (status IN ('applied', 'awaiting', 'declined', 'withdrawn'))");
        $this->addSql('ALTER TABLE credit_corrections ADD CONSTRAINT credit_correction_credits CHECK (credits >= 1)');
        $this->addSql(<<<'SQL'
            ALTER TABLE credit_corrections ADD CONSTRAINT credit_correction_line CHECK (
                (kind = 'grant' AND channel IS NULL AND line_date IS NULL AND line_units IS NULL)
                OR (kind = 'credit_back' AND channel IN ('whatsapp', 'sms') AND line_date IS NOT NULL AND line_units IS NOT NULL)
            )
            SQL);

        // The owner's 10,000 (19 Oct, on bm's memo #4131), on the unit costs now in force and from the same moment, since nothing else in it changes. Published a second after them: run with sc-3932's in one transaction, NOW() would tie the two and leave the id to choose.
        $this->addSql(<<<'SQL'
            INSERT INTO catalogue_versions (id, part, name, terms, note, published_by, published_at, effective_from)
            SELECT gen_random_uuid(),
                   'unit_costs',
                   '2026-12-13',
                   terms || '{"support_approval_above": 10000}'::jsonb,
                   'A grant or credit back by support of more than 10,000 credits waits for a second agent (sc-147455). Every unit cost is as in ' || name || '.',
                   'sc-147455',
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
        $this->addSql("DELETE FROM catalogue_versions WHERE part = 'unit_costs' AND published_by = 'sc-147455'");
        $this->addSql('DROP TABLE credit_corrections');
    }
}
