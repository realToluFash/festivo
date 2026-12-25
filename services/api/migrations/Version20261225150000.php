<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225150000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps who ran the last single sign-on test, so its name and address go with their account (sc-206806).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE organisation_sso_providers ADD tested_by_id UUID DEFAULT NULL');
        $this->addSql(<<<'SQL'
            UPDATE organisation_sso_providers p
               SET tested_by_id = (
                       SELECT a.actor_id
                         FROM audit_entries a
                         JOIN users u ON u.id = a.actor_id
                        WHERE a.organisation_id = p.organisation_id
                          AND a.action = 'sso.tested'
                          AND a.occurred_at >= p.saved_at
                        ORDER BY a.occurred_at DESC, a.id DESC
                        LIMIT 1
                   )
             WHERE p.tested_email IS NOT NULL
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE organisation_sso_providers
                ADD CONSTRAINT fk_sso_provider_tested_by FOREIGN KEY (tested_by_id) REFERENCES users (id) ON DELETE SET NULL
            SQL);
        $this->addSql('CREATE INDEX idx_sso_provider_tested_by ON organisation_sso_providers (tested_by_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE organisation_sso_providers DROP CONSTRAINT fk_sso_provider_tested_by');
        $this->addSql('DROP INDEX idx_sso_provider_tested_by');
        $this->addSql('ALTER TABLE organisation_sso_providers DROP tested_by_id');
    }
}
