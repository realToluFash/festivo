<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261204120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A Not sure yet guest chooses when to be asked again (sc-1363).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guests
                ADD ask_again    VARCHAR(16) DEFAULT NULL,
                ADD ask_again_on DATE DEFAULT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guests
                DROP ask_again,
                DROP ask_again_on
            SQL);
    }
}
