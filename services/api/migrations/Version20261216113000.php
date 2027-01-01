<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261216113000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Stores the audience size of each change in a sent notice.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages ADD change_audience_counts JSONB DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages DROP change_audience_counts');
    }
}
