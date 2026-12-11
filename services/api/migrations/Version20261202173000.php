<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261202173000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'The invitation (sc-3971): a guest message says whether it is the hosts\' message or Soirely\'s invitation, and whether an invitation goes again to guests already invited.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_messages
                ADD kind  VARCHAR(12) DEFAULT 'message' NOT NULL,
                ADD again BOOLEAN     DEFAULT false     NOT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_messages
                DROP kind,
                DROP again
            SQL);
    }
}
