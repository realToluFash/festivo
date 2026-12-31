<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212234500 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Links an enquiry to the event it became, and keeps when that event was deleted (sc-31232). Every enquiry before it has no event: a Won one cannot exist yet.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE enquiries
                ADD event_id         UUID DEFAULT NULL,
                ADD event_deleted_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL
            SQL);
        $this->addSql('ALTER TABLE enquiries ADD CONSTRAINT FK_E7F817C171F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_E7F817C171F7E88B ON enquiries (event_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX UNIQ_E7F817C171F7E88B');
        $this->addSql('ALTER TABLE enquiries DROP CONSTRAINT FK_E7F817C171F7E88B');
        $this->addSql(<<<'SQL'
            ALTER TABLE enquiries
                DROP event_id,
                DROP event_deleted_at
            SQL);
    }
}
