<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261209120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Each assistant turn keeps the resource URIs it named (sc-78).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions ADD resources JSON DEFAULT '[]' NOT NULL
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions ALTER resources DROP DEFAULT
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE assistant_interactions DROP resources');
    }
}
