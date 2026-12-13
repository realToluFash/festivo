<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213160000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Support overrides (sc-147454), and a plans version giving every plan the 30 days an override may run, every subscription on the version it copies moved onto it. No override predates this.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE support_overrides (
                id               UUID NOT NULL,
                organisation_id  UUID NOT NULL,
                limit_name       VARCHAR(32) DEFAULT NULL,
                feature          VARCHAR(32) DEFAULT NULL,
                value            BIGINT DEFAULT NULL,
                ends_at          TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                agent_id         UUID NOT NULL,
                agent_name       VARCHAR(255) NOT NULL,
                reason           VARCHAR(2000) NOT NULL,
                added_at         TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                ended_at         TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ended_by_name    VARCHAR(255) DEFAULT NULL,
                end_reason       VARCHAR(2000) DEFAULT NULL,
                created_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id),
                CONSTRAINT support_override_one_thing CHECK ((limit_name IS NULL) <> (feature IS NULL)),
                CONSTRAINT support_override_limit_value CHECK ((limit_name IS NULL) = (value IS NULL))
            )
            SQL);
        $this->addSql('CREATE INDEX idx_support_override_organisation ON support_overrides (organisation_id, ends_at)');
        $this->addSql('CREATE INDEX IDX_7D3E414C9E6B1585 ON support_overrides (organisation_id)');
        $this->addSql('ALTER TABLE support_overrides ADD CONSTRAINT FK_7D3E414C9E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');

        // The 30 days are the catalogue's (owner, 19 Oct, sc-3952). A version is never edited (sc-3928), so this publishes the one in force with them added to every plan, and moves whoever is on that one across.
        $this->addSql(<<<'SQL'
            INSERT INTO catalogue_versions (id, part, name, terms, note, published_by, published_at, effective_from)
            SELECT gen_random_uuid(),
                   'plans',
                   '2026-12-13 support overrides',
                   (SELECT jsonb_object_agg(plan.key, plan.value || '{"support_override_days": 30}'::jsonb) FROM jsonb_each(terms) AS plan),
                   'Support may override a limit or feature for up to 30 days (sc-147454). Everything else is as in ' || name || '.',
                   'sc-147454',
                   GREATEST(NOW(), published_at + INTERVAL '1 second'),
                   GREATEST(NOW(), effective_from + INTERVAL '1 second')
            FROM   catalogue_versions
            WHERE  part = 'plans'
            ORDER  BY effective_from DESC, published_at DESC, name DESC
            LIMIT  1
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE subscriptions
            SET    catalogue_version_id = (SELECT id FROM catalogue_versions WHERE part = 'plans' AND name = '2026-12-13 support overrides')
            WHERE  catalogue_version_id = (
                       SELECT id
                       FROM   catalogue_versions
                       WHERE  part = 'plans' AND name <> '2026-12-13 support overrides'
                       ORDER  BY effective_from DESC, published_at DESC, name DESC
                       LIMIT  1
                   )
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE subscriptions
            SET    catalogue_version_id = (
                       SELECT id
                       FROM   catalogue_versions
                       WHERE  part = 'plans' AND name <> '2026-12-13 support overrides'
                       ORDER  BY effective_from DESC, published_at DESC, name DESC
                       LIMIT  1
                   )
            WHERE  catalogue_version_id = (SELECT id FROM catalogue_versions WHERE part = 'plans' AND name = '2026-12-13 support overrides')
            SQL);
        $this->addSql("DELETE FROM catalogue_versions WHERE part = 'plans' AND name = '2026-12-13 support overrides'");
        $this->addSql('DROP TABLE support_overrides');
    }
}
