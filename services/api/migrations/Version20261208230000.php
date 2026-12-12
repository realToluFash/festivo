<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261208230000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'The call id an assistant answer issued, so a call to the server\'s tools can be traced to it; turns before this carry none, so no call can be traced to them (sc-79).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE assistant_interactions ADD tool_call_id VARCHAR(128) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE assistant_interactions DROP tool_call_id');
    }
}
