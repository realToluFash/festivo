<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261216112000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Stores whether guests can write from their pages and individual stops (sc-3978).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events ADD guests_can_write BOOLEAN DEFAULT TRUE NOT NULL');
        $this->addSql(<<<'SQL'
            ALTER TABLE guests
                ADD page_writing_stopped_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD page_writing_stopped_by VARCHAR(720) DEFAULT NULL,
                ADD page_writing_stopped_by_id UUID DEFAULT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guests
                DROP page_writing_stopped_at,
                DROP page_writing_stopped_by,
                DROP page_writing_stopped_by_id
            SQL);
        $this->addSql('ALTER TABLE events DROP guests_can_write');
    }
}
