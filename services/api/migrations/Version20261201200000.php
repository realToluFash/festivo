<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261201200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A message keeps the paid channels a Send without took off, so their people are not told on another instead (sc-114844).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages ADD dropped_channels JSONB DEFAULT \'[]\' NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages DROP dropped_channels');
    }
}
