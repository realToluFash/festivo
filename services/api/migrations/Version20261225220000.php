<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225220000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps the key each kitchen copy was recorded with, and the keys a host was told recorded nothing, so none of them records later (sc-209019).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE kitchen_copies ADD idempotency_key VARCHAR(100) DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX uniq_kitchen_copy_idempotency ON kitchen_copies (event_id, recorded_by_id, idempotency_key)');
        $this->addSql(<<<'SQL'
            CREATE TABLE kitchen_copy_closed_attempts (
                event_id        UUID NOT NULL,
                recorded_by_id  UUID NOT NULL,
                idempotency_key VARCHAR(100) NOT NULL,
                closed_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (event_id, recorded_by_id, idempotency_key)
            )
            SQL);
        $this->addSql('ALTER TABLE kitchen_copy_closed_attempts ADD CONSTRAINT fk_kitchen_closed_attempt_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE kitchen_copy_closed_attempts ADD CONSTRAINT fk_kitchen_closed_attempt_recorded_by FOREIGN KEY (recorded_by_id) REFERENCES users (id) ON DELETE CASCADE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE kitchen_copy_closed_attempts');
        $this->addSql('DROP INDEX uniq_kitchen_copy_idempotency');
        $this->addSql('ALTER TABLE kitchen_copies DROP idempotency_key');
    }
}
