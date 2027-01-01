<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261214220000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Distinguish held delivery queue positions within the same second (sc-4329).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE notification_deliveries ADD credit_release_slot_id UUID DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE notification_deliveries
            SET next_attempt_at = created_at
            WHERE credit_release_slot_id IS NOT NULL
            SQL);
        $this->addSql('ALTER TABLE notification_deliveries DROP credit_release_slot_id');
    }
}
