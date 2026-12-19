<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261214100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps the guests a message went to on their page, so one sent with no channel ticked still has its audience (sc-3966).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages ADD went_to JSONB DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages DROP went_to');
    }
}
