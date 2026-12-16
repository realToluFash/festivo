<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'An organisation whose only time on Enterprise is a staff trial is under the fixed guest data period again (sc-165328): a period or a hold set during the trial no longer applies, and with no run it starts with its notice now.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TEMPORARY TABLE trialled_only AS
            SELECT r.organisation_id
            FROM   guest_data_retentions r
            WHERE  NOT r.fixed_period
              AND  EXISTS (SELECT 1 FROM trials t WHERE t.organisation_id = r.organisation_id)
              AND  NOT EXISTS (SELECT 1 FROM contracts c WHERE c.organisation_id = r.organisation_id)
              AND  NOT EXISTS (
                       SELECT 1
                       FROM   subscriptions s
                       WHERE  s.organisation_id = r.organisation_id
                         AND  s.plan = 'enterprise'
                         AND  NOT EXISTS (SELECT 1 FROM trials t WHERE t.organisation_id = r.organisation_id AND t.ended_at IS NULL))
              AND  NOT EXISTS (
                       SELECT 1
                       FROM   subscriptions s
                       JOIN   subscription_changes c ON c.subscription_id = s.id
                       WHERE  s.organisation_id = r.organisation_id
                         AND  c.kind = 'plan'
                         AND  'enterprise' IN (c.from_value, c.to_value)
                         AND  NOT EXISTS (
                                  SELECT 1
                                  FROM   trials t
                                  WHERE  t.organisation_id = r.organisation_id
                                    AND  (   (c.to_value = 'enterprise'
                                              AND c.actor_label = t.agent_name
                                              AND c.reason = t.reason
                                              AND c.occurred_at BETWEEN t.started_at - INTERVAL '1 minute' AND t.started_at + INTERVAL '1 minute')
                                          OR (c.from_value = 'enterprise'
                                              AND c.actor_label = 'app:billing:trials:' || t.id || ':end'))))
            SQL);
        $this->addSql(<<<'SQL'
            DELETE FROM guest_data_holds
            WHERE  organisation_id IN (SELECT organisation_id FROM trialled_only)
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE guest_data_retentions
            SET    fixed_period       = true,
                   period_days        = NULL,
                   run_at             = NULL,
                   run_event_ids      = '[]'::jsonb,
                   left_enterprise_at = NULL,
                   updated_at         = NOW()
            WHERE  organisation_id IN (SELECT organisation_id FROM trialled_only)
            SQL);
        $this->addSql('DROP TABLE trialled_only');
    }

    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException('A period or a hold set during a trial is not kept.');
    }
}
