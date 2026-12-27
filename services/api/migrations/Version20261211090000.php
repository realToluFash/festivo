<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261211090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A turn records the version of the prompt it was sent, the SHA-256 of its prompt files; turns before it have none (sc-3986).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions
                ADD prompt_version CHAR(64) DEFAULT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions
                DROP prompt_version
            SQL);
    }
}
