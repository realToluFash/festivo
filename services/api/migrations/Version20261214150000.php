<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261214150000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A credit back keeps the stretch of time its line covers (sc-169340), so on an account paying for organisations in different time zones it counts against the same sends on every organisation\'s line. One made before covers the day it names in its organisation\'s time zone now.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE credit_corrections
              ADD covers_from  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
              ADD covers_until TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL
            SQL);
        // An organisation that has since gone leaves its credit back on the time zone of one still paying on the account, and UTC once none is.
        $this->addSql(<<<'SQL'
            UPDATE credit_corrections c
            SET covers_from  = (c.line_date::timestamp AT TIME ZONE z.zone) AT TIME ZONE 'UTC',
                covers_until = ((c.line_date + 1)::timestamp AT TIME ZONE z.zone) AT TIME ZONE 'UTC'
            FROM (
                SELECT c2.id, COALESCE(
                    (SELECT o.timezone FROM organisations o WHERE o.id = c2.organisation_id),
                    (SELECT o.timezone FROM subscriptions s JOIN organisations o ON o.id = s.organisation_id WHERE s.billing_account_id = c2.billing_account_id ORDER BY o.id LIMIT 1),
                    'UTC'
                ) AS zone
                FROM credit_corrections c2
                WHERE c2.kind = 'credit_back'
            ) z
            WHERE z.id = c.id
            SQL);
        $this->addSql('ALTER TABLE credit_corrections DROP CONSTRAINT credit_correction_line');
        $this->addSql(<<<'SQL'
            ALTER TABLE credit_corrections ADD CONSTRAINT credit_correction_line CHECK (
                (kind = 'grant' AND channel IS NULL AND line_date IS NULL AND line_units IS NULL AND covers_from IS NULL AND covers_until IS NULL)
                OR (kind = 'credit_back' AND channel IN ('whatsapp', 'sms') AND line_date IS NOT NULL AND line_units IS NOT NULL AND covers_from IS NOT NULL AND covers_until IS NOT NULL AND covers_from < covers_until)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_credit_correction_stretch ON credit_corrections (billing_account_id, channel, covers_from)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX idx_credit_correction_stretch');
        $this->addSql('ALTER TABLE credit_corrections DROP CONSTRAINT credit_correction_line');
        $this->addSql(<<<'SQL'
            ALTER TABLE credit_corrections ADD CONSTRAINT credit_correction_line CHECK (
                (kind = 'grant' AND channel IS NULL AND line_date IS NULL AND line_units IS NULL)
                OR (kind = 'credit_back' AND channel IN ('whatsapp', 'sms') AND line_date IS NOT NULL AND line_units IS NOT NULL)
            )
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE credit_corrections
              DROP COLUMN covers_from,
              DROP COLUMN covers_until
            SQL);
    }
}
