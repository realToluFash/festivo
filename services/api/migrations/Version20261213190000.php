<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213190000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Guest data erased 365 days after an event in an organisation never on Enterprise (sc-150569): every organisation gets its retention, fixed unless its subscription is or has been on Enterprise; a fixed one with no run starts with its notice now.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_data_retentions ADD fixed_period BOOLEAN DEFAULT false NOT NULL');
        $this->addSql(<<<'SQL'
            INSERT INTO guest_data_retentions (id, organisation_id, period_days, run_at, run_event_ids, left_enterprise_at, fixed_period, created_at, updated_at)
            SELECT gen_random_uuid(), o.id, NULL, NULL, '[]'::jsonb, NULL,
                   NOT EXISTS (
                       SELECT 1
                       FROM   subscriptions s
                       WHERE  s.organisation_id = o.id
                         AND  (s.plan = 'enterprise' OR EXISTS (
                                  SELECT 1 FROM subscription_changes c
                                  WHERE  c.subscription_id = s.id
                                    AND  c.kind = 'plan'
                                    AND  'enterprise' IN (c.from_value, c.to_value)))
                   ),
                   NOW(), NOW()
            FROM   organisations o
            WHERE  NOT EXISTS (SELECT 1 FROM guest_data_retentions r WHERE r.organisation_id = o.id)
            SQL);
        $this->addSql('ALTER TABLE guest_data_retentions ALTER fixed_period DROP DEFAULT');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DELETE FROM guest_data_retentions WHERE fixed_period');
        $this->addSql('ALTER TABLE guest_data_retentions DROP fixed_period');
    }
}
