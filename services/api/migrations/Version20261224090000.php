<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261224090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Lets guests open a cover whole, and keeps the start, end and venue it was saved with (sc-203585).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE event_covers
                ADD width               INT DEFAULT NULL,
                ADD height              INT DEFAULT NULL,
                ADD guests_can_open     BOOLEAN DEFAULT false NOT NULL,
                ADD saved_starts_at     TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD saved_ends_at       TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD saved_venue_name    VARCHAR(480) DEFAULT NULL,
                ADD saved_venue_address VARCHAR(1200) DEFAULT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE event_covers
                DROP width,
                DROP height,
                DROP guests_can_open,
                DROP saved_starts_at,
                DROP saved_ends_at,
                DROP saved_venue_name,
                DROP saved_venue_address
            SQL);
    }
}
