<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261129200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'How a guest request ended, who closed it and when, and a decline\'s reason (sc-105569).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_requests
                ADD closed_by_id UUID DEFAULT NULL,
                ADD outcome      VARCHAR(16) DEFAULT NULL,
                ADD reason       VARCHAR(800) DEFAULT NULL,
                ADD closed_at    TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL
            SQL);
        $this->addSql('CREATE INDEX IDX_4AF1E2EE1FA7797 ON guest_requests (closed_by_id)');
        $this->addSql('ALTER TABLE guest_requests ADD CONSTRAINT FK_GUEST_REQUESTS_CLOSED_BY FOREIGN KEY (closed_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_requests DROP CONSTRAINT FK_GUEST_REQUESTS_CLOSED_BY');
        $this->addSql('DROP INDEX IDX_4AF1E2EE1FA7797');
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_requests
                DROP closed_by_id,
                DROP outcome,
                DROP reason,
                DROP closed_at
            SQL);
    }
}
