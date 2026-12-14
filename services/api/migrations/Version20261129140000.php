<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261129140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'What a guest asked for at a table, and who took it (sc-4023).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE guest_requests (
                id           UUID NOT NULL,
                event_id     UUID NOT NULL,
                raised_by_id UUID NOT NULL,
                taken_by_id  UUID DEFAULT NULL,
                table_key    VARCHAR(80) NOT NULL,
                seat         VARCHAR(40) DEFAULT NULL,
                kind         VARCHAR(16) NOT NULL,
                words        VARCHAR(800) NOT NULL,
                opened_at    TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                taken_at     TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_guest_request_event ON guest_requests (event_id)');
        $this->addSql('CREATE INDEX IDX_4AF1E2EB0CDEB44 ON guest_requests (raised_by_id)');
        $this->addSql('CREATE INDEX IDX_4AF1E2E17F014F6 ON guest_requests (taken_by_id)');
        $this->addSql('ALTER TABLE guest_requests ADD CONSTRAINT FK_GUEST_REQUESTS_EVENT FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_requests ADD CONSTRAINT FK_GUEST_REQUESTS_RAISED_BY FOREIGN KEY (raised_by_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_requests ADD CONSTRAINT FK_GUEST_REQUESTS_TAKEN_BY FOREIGN KEY (taken_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE guest_requests');
    }
}
