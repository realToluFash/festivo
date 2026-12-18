<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A cue text keeps how much later the changes since it went have put its cue, and where its one correction stands (sc-14700).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE cue_texts
                ADD later_by_seconds INT DEFAULT 0 NOT NULL,
                ADD correction       VARCHAR(16) DEFAULT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE cue_texts
                DROP later_by_seconds,
                DROP correction
            SQL);
    }
}
