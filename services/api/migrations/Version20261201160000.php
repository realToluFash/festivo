<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261201160000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A failed payment (sc-3937): a subscription holds when its renewal first failed, the provider\'s next try and when it became read-only, and the plans catalogue in force gives Enterprise its days of retries and of read-only (owner, 19 Oct, on memo sc-3928 #4131, table E).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE subscriptions
                ADD past_due_since   TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD retry_at         TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD read_only_since  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL
            SQL);
        $this->addSql("UPDATE subscriptions SET past_due_since = provider_updated_at WHERE status IN ('past_due', 'read_only')");
        $this->addSql("UPDATE subscriptions SET read_only_since = provider_updated_at WHERE status = 'read_only'");

        $this->addSql(<<<'SQL'
            UPDATE catalogue_versions
            SET    terms = jsonb_set(terms, '{enterprise,non_payment}', '{"retry_days": 14, "read_only_days": 30}')
            WHERE  part = 'plans' AND name = '2026-10-19'
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql("UPDATE catalogue_versions SET terms = terms #- '{enterprise,non_payment}' WHERE part = 'plans' AND name = '2026-10-19'");
        $this->addSql('ALTER TABLE subscriptions DROP past_due_since, DROP retry_at, DROP read_only_since');
    }
}
