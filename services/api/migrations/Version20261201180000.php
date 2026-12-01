<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261201180000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A failed payment (sc-3937): a subscription holds when its renewal first failed, the provider\'s next try and when it became read-only and when it last changed status, and the plans catalogue gives each paid plan its days of retries and of read-only.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE subscriptions
                ADD past_due_since    TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD retry_at          TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD read_only_since   TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD status_changed_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE subscriptions
            SET    past_due_since = provider_updated_at
            WHERE  status IN ('past_due', 'read_only')
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE subscriptions
            SET    read_only_since = provider_updated_at
            WHERE  status = 'read_only'
            SQL);

        $this->addSql(<<<'SQL'
            INSERT INTO catalogue_versions (id, part, name, terms, note, published_by, published_at, effective_from)
            SELECT gen_random_uuid(),
                   'plans',
                   '2026-12-01 non-payment',
                   jsonb_set(terms, '{enterprise,non_payment}', '{"retry_days": 14, "read_only_days": 30}'),
                   'A renewal that fails is retried for 14 days, then the organisation is read-only for 30 days before it moves to Free (owner, 19 Oct, on memo sc-3928 #4131, table E; sc-3937).',
                   'sc-3937',
                   NOW(),
                   NOW()
            FROM   catalogue_versions
            WHERE  part = 'plans'
            ORDER  BY effective_from DESC, published_at DESC
            LIMIT  1
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql("DELETE FROM catalogue_versions WHERE part = 'plans' AND name = '2026-12-01 non-payment' AND NOT EXISTS (SELECT 1 FROM subscriptions WHERE catalogue_version_id = catalogue_versions.id)");
        $this->addSql(<<<'SQL'
            ALTER TABLE subscriptions
                DROP past_due_since,
                DROP retry_at,
                DROP read_only_since,
                DROP status_changed_at
            SQL);
    }
}
