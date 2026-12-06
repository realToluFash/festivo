<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261206120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'When each usage reservation\'s message went to its channel, so the 24-hour release stops only messages not yet handed off (sc-127811).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE usage_reservations ADD handed_off_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE usage_reservations DROP handed_off_at');
    }
}
