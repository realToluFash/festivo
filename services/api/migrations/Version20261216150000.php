<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261216150000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Publish Solo and Agency USD prices for tiers B and C (sc-181855).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            INSERT INTO catalogue_versions (id, part, name, terms, note, published_by, published_at, effective_from)
            SELECT gen_random_uuid(),
                   'plans',
                   '2026-12-16 country tier prices',
                   jsonb_set(
                       jsonb_set(terms, '{solo,tier_prices}', '{
                           "B": {"month": 3400, "year": 34000},
                           "C": {"month": 2500, "year": 25000}
                       }'::jsonb),
                       '{agency,tier_prices}', '{
                           "B": {"month": 8900, "year": 89000},
                           "C": {"month": 6500, "year": 65000}
                       }'::jsonb
                   ),
                   'Tier B and C USD prices for Solo and Agency. Otherwise as in ' || name || '.',
                   'sc-181855',
                   NOW(),
                   GREATEST(NOW(), effective_from + INTERVAL '1 second')
            FROM   catalogue_versions
            WHERE  part = 'plans'
              AND  jsonb_exists(terms, 'solo')
              AND  jsonb_exists(terms, 'agency')
            ORDER  BY effective_from DESC, published_at DESC, name DESC
            LIMIT  1
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException('Subscribers may already have bought plans at the tier prices.');
    }
}
