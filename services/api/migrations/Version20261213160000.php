<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213160000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Staff give an organisation one 30-day Enterprise trial and extend it once by up to 30 days (sc-147457): each trial is kept after it ends, and the plans catalogue gives Enterprise its trial terms.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE trials (
                id                   UUID NOT NULL,
                organisation_id      UUID NOT NULL,
                started_at           TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                ends_at              TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                agent_name           VARCHAR(255) NOT NULL,
                reason               VARCHAR(2000) NOT NULL,
                extensions           INT NOT NULL,
                extended_days        INT NOT NULL,
                ending_reminded_for  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ended_at             TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                created_at           TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at           TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_trial_organisation ON trials (organisation_id)');
        $this->addSql('ALTER TABLE trials ADD CONSTRAINT FK_AD1C40689E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');

        // A version is never edited (sc-3928): this publishes the one in force with Enterprise's trial added. A trial reads the version in force when it starts, so nobody is moved.
        $this->addSql(<<<'SQL'
            INSERT INTO catalogue_versions (id, part, name, terms, note, published_by, published_at, effective_from)
            SELECT gen_random_uuid(),
                   'plans',
                   '2026-12-13 enterprise trial',
                   jsonb_set(terms, '{enterprise,trial}', '{"days": 30, "per_organisation": 1, "extensions": 1, "extension_days": 30}'),
                   'Staff give an organisation one 30-day Enterprise trial and extend it once by up to 30 days (owner, 19 Oct, on memo #4131, table E; sc-147457). Everything else is as in ' || name || '.',
                   'sc-147457',
                   GREATEST(NOW(), published_at + INTERVAL '1 second'),
                   GREATEST(NOW(), effective_from + INTERVAL '1 second')
            FROM   catalogue_versions
            WHERE  part = 'plans'
            ORDER  BY effective_from DESC, published_at DESC, name DESC
            LIMIT  1
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql("DELETE FROM catalogue_versions WHERE part = 'plans' AND name = '2026-12-13 enterprise trial' AND NOT EXISTS (SELECT 1 FROM subscriptions WHERE catalogue_version_id = catalogue_versions.id)");
        $this->addSql('DROP TABLE trials');
    }
}
