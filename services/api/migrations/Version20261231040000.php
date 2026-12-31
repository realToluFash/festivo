<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261231040000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps which outstanding holds an ended month of included credits still pays for, and what the month allows without them (sc-222309).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE included_credit_grants ADD kept_amount INT DEFAULT NULL');
        $this->addSql(<<<'SQL'
            CREATE TABLE included_credit_holds (
                reservation_id            UUID NOT NULL,
                included_credit_grant_id  UUID NOT NULL,
                credits                   INT NOT NULL,
                PRIMARY KEY (reservation_id, included_credit_grant_id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_included_credit_hold_grant ON included_credit_holds (included_credit_grant_id)');
        $this->addSql('ALTER TABLE included_credit_holds ADD CONSTRAINT fk_included_credit_hold_reservation FOREIGN KEY (reservation_id) REFERENCES usage_reservations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE included_credit_holds ADD CONSTRAINT fk_included_credit_hold_grant FOREIGN KEY (included_credit_grant_id) REFERENCES included_credit_grants (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE included_credit_holds ADD CONSTRAINT included_credit_hold_credits CHECK (credits > 0)');

        // What the plan's end leaves above Free's allowance, then a month a paid plan's own month replaced, then one that ran out while its last credits were held.
        $this->addSql(<<<'SQL'
            UPDATE included_credit_grants g
            SET kept_amount = (v.terms #>> '{free,limits,credits,amount}')::int
            FROM subscriptions s
            JOIN catalogue_versions v ON v.id = s.catalogue_version_id
            WHERE s.organisation_id = g.organisation_id
              AND s.plan = 'free'
              AND g.lapsed_at IS NULL
              AND g.amount > (v.terms #>> '{free,limits,credits,amount}')::int
              AND (
                  EXISTS (SELECT 1 FROM credit_ledger_entries e WHERE e.kind = 'lapsed' AND starts_with(e.reference, 'lapsed/' || g.id || '/'))
                  OR g.amount - g.used <= (
                      SELECT SUM(r.credit_units_held * r.credits_per_unit)
                      FROM usage_reservations r
                      WHERE r.billing_account_id = g.billing_account_id
                        AND r.released_at IS NULL
                        AND (r.handed_off_at IS NOT NULL OR r.kind NOT IN ('email', 'sms', 'whatsapp'))
                  )
              )
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE included_credit_grants g
            SET kept_amount = 0
            WHERE g.lapsed_at IS NOT NULL
               OR EXISTS (SELECT 1 FROM included_credit_grants later WHERE later.organisation_id = g.organisation_id AND later.period_start > g.period_start)
            SQL);
        $this->addSql(<<<'SQL'
            WITH months AS (
                SELECT g.id, g.billing_account_id, g.period_end, g.kept_amount > 0 AS cut,
                       g.amount - g.used + COALESCE((SELECT SUM(e.credits) FROM credit_ledger_entries e WHERE e.kind = 'lapsed' AND e.reference = 'lapsed/' || g.id), 0) AS credits
                FROM included_credit_grants g
                WHERE g.kept_amount IS NOT NULL
            ), placed_months AS (
                SELECT m.*, SUM(m.credits) OVER (PARTITION BY m.billing_account_id ORDER BY m.period_end, m.id) AS upto
                FROM months m
                WHERE m.credits > 0
            ), holds AS (
                SELECT r.id, r.billing_account_id, r.reserved_at, r.credit_units_held * r.credits_per_unit AS credits,
                       r.handed_off_at IS NOT NULL OR r.kind NOT IN ('email', 'sms', 'whatsapp') AS under_way
                FROM usage_reservations r
                WHERE r.released_at IS NULL AND r.credit_units_held * r.credits_per_unit > 0
            ), placed_holds AS (
                SELECT h.*, SUM(h.credits) OVER (PARTITION BY h.billing_account_id ORDER BY h.under_way DESC, h.reserved_at, h.id) AS upto
                FROM holds h
            )
            INSERT INTO included_credit_holds (reservation_id, included_credit_grant_id, credits)
            SELECT h.id, m.id, LEAST(m.upto, h.upto) - GREATEST(m.upto - m.credits, h.upto - h.credits)
            FROM placed_months m
            JOIN placed_holds h ON h.billing_account_id = m.billing_account_id
            WHERE LEAST(m.upto, h.upto) > GREATEST(m.upto - m.credits, h.upto - h.credits)
              AND h.reserved_at < m.period_end
              AND (h.under_way OR NOT m.cut)
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE included_credit_grants g
            SET amount = g.used + COALESCE((SELECT SUM(h.credits) FROM included_credit_holds h WHERE h.included_credit_grant_id = g.id), 0)
            WHERE g.kept_amount = 0
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE included_credit_holds');
        $this->addSql('ALTER TABLE included_credit_grants DROP kept_amount');
    }
}
