<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261210220000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A turn records the prompt tokens Anthropic wrote to its cache and read from it, billed apart from input_tokens (sc-80924).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions
                ADD cache_creation_input_tokens  INT DEFAULT 0 NOT NULL,
                ADD cache_read_input_tokens      INT DEFAULT 0 NOT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions
                DROP cache_creation_input_tokens,
                DROP cache_read_input_tokens
            SQL);
    }
}
