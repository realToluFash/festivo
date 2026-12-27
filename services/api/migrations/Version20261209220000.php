<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261209220000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'The place ID a venue was picked from, kept for good where Google lets nothing else of the pick be (sc-141233). Events saved before it keep none.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events ADD venue_place_id VARCHAR(255) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events DROP venue_place_id');
    }
}
