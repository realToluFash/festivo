<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261216130000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Publish Solo and Agency, and include guest data deletion on Free (sc-181851).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            WITH previous AS (
                SELECT *
                FROM   catalogue_versions
                WHERE  part = 'plans'
                ORDER  BY effective_from DESC, published_at DESC, name DESC
                LIMIT  1
            ), free AS (
                SELECT CASE WHEN jsonb_exists(terms -> 'free' -> 'features', 'guest_data_deletion')
                            THEN terms -> 'free' -> 'features'
                            ELSE (terms -> 'free' -> 'features') || '["guest_data_deletion"]'::jsonb
                       END AS features
                FROM previous
            ), paid AS (
                SELECT features || '["margin", "enquiries"]'::jsonb AS solo_features,
                       jsonb_build_object(
                           'sales', 'self_serve',
                           'support_override_days', 30,
                           'non_payment', terms -> 'enterprise' -> 'non_payment'
                       ) AS common
                FROM previous CROSS JOIN free
            )
            INSERT INTO catalogue_versions (id, part, name, terms, note, published_by, published_at, effective_from)
            SELECT gen_random_uuid(),
                   'plans',
                   '2026-12-16 solo and agency',
                   jsonb_set(terms, '{free,features}', features) || jsonb_build_object(
                       'solo', common || jsonb_build_object(
                           'features', solo_features,
                           'limits', '{
                               "live_events":      {"kind": "hard", "amount": 10},
                               "guests_per_event": {"kind": "hard", "amount": "unlimited"},
                               "team_seats":       {"kind": "hard", "amount": 3},
                               "email":            {"kind": "included", "amount": 10000},
                               "sms":              {"kind": "metered", "amount": 0},
                               "whatsapp":         {"kind": "metered", "amount": 0},
                               "ai_requests":      {"kind": "metered", "amount": 25},
                               "storage_bytes":    {"kind": "metered", "amount": 20000000000},
                               "credits":          {"kind": "credits", "amount": 500}
                           }'::jsonb,
                           'prices', '{"USD":{"month":4900,"year":49000},"EUR":{"month":4500,"year":45000},"GBP":{"month":3900,"year":39000}}'::jsonb
                       ),
                       'agency', common || jsonb_build_object(
                           'features', solo_features || '["branding"]'::jsonb,
                           'limits', '{
                               "live_events":      {"kind": "hard", "amount": 30},
                               "guests_per_event": {"kind": "hard", "amount": "unlimited"},
                               "team_seats":       {"kind": "hard", "amount": 10},
                               "email":            {"kind": "included", "amount": 30000},
                               "sms":              {"kind": "metered", "amount": 0},
                               "whatsapp":         {"kind": "metered", "amount": 0},
                               "ai_requests":      {"kind": "metered", "amount": 50},
                               "storage_bytes":    {"kind": "metered", "amount": 50000000000},
                               "credits":          {"kind": "credits", "amount": 1500}
                           }'::jsonb,
                           'prices', '{"USD":{"month":12900,"year":129000},"EUR":{"month":11900,"year":119000},"GBP":{"month":9900,"year":99000}}'::jsonb
                       )
                   ),
                   'Solo and Agency are self-serve, and Free includes guest data deletion. Otherwise as in ' || name || '.',
                   'sc-181851',
                   NOW(),
                   GREATEST(NOW(), effective_from + INTERVAL '1 second')
            FROM previous CROSS JOIN free CROSS JOIN paid
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException('Subscribers may already have bought Solo or Agency.');
    }
}
