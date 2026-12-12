<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A cue text keeps the expected start it gave, and where its one correction stands (sc-14700).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE cue_texts
                ADD said_starts_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD correction      VARCHAR(16) DEFAULT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE cue_texts
                DROP said_starts_at,
                DROP correction
            SQL);
    }
}
