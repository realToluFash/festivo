<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261214190000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Allow pasted guest imports to have no file name (sc-171854).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_imports ALTER COLUMN file_name DROP NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE guest_imports SET file_name = 'Pasted list' WHERE file_name IS NULL
            SQL);
        $this->addSql('ALTER TABLE guest_imports ALTER COLUMN file_name SET NOT NULL');
    }
}
