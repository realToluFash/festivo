<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212213000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Each assistant turn records whether its context\'s fallback model answered it rather than the primary (sc-3987).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE assistant_interactions ADD fell_back BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE assistant_interactions DROP fell_back');
    }
}
