<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261224090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps the sends a host was told were never accepted, so none of them is accepted later (sc-203546).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE guest_message_closed_attempts (
                event_id        UUID NOT NULL,
                created_by_id   UUID NOT NULL,
                idempotency_key VARCHAR(100) NOT NULL,
                closed_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (event_id, created_by_id, idempotency_key)
            )
            SQL);
        $this->addSql('ALTER TABLE guest_message_closed_attempts ADD CONSTRAINT fk_closed_attempt_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE guest_message_closed_attempts ADD CONSTRAINT fk_closed_attempt_created_by FOREIGN KEY (created_by_id) REFERENCES users (id) ON DELETE CASCADE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE guest_message_closed_attempts');
    }
}
