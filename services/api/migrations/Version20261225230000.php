<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225230000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps the key each group of people added to a roster together was sent with, for 24 hours, so a retry adds nobody twice (sc-209812).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE staff_batches (
                id              UUID NOT NULL,
                event_id        UUID NOT NULL,
                added_by_id     UUID NOT NULL,
                idempotency_key VARCHAR(255) NOT NULL,
                fingerprint     VARCHAR(64) NOT NULL,
                added           INT NOT NULL,
                added_at        TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_staff_batch_key ON staff_batches (event_id, added_by_id, idempotency_key)');
        $this->addSql('CREATE INDEX idx_staff_batch_added_at ON staff_batches (added_at)');
        $this->addSql('ALTER TABLE staff_batches ADD CONSTRAINT fk_staff_batch_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE staff_batches ADD CONSTRAINT fk_staff_batch_added_by FOREIGN KEY (added_by_id) REFERENCES users (id) ON DELETE CASCADE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE staff_batches');
    }
}
