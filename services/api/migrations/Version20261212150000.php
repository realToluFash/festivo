<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212150000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'An organisation records who accepted the Terms for it in founding it, when, and the effective date of the Terms accepted (sc-150522). One founded before has none.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE organisations
                ADD terms_accepted_by_id UUID DEFAULT NULL,
                ADD terms_accepted_at    TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD terms_accepted       DATE DEFAULT NULL
            SQL);
        $this->addSql('ALTER TABLE organisations ADD CONSTRAINT FK_D7E459ACABE9F7E7 FOREIGN KEY (terms_accepted_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('CREATE INDEX IDX_D7E459ACABE9F7E7 ON organisations (terms_accepted_by_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE organisations DROP CONSTRAINT FK_D7E459ACABE9F7E7');
        $this->addSql('DROP INDEX IDX_D7E459ACABE9F7E7');
        $this->addSql(<<<'SQL'
            ALTER TABLE organisations
                DROP terms_accepted_by_id,
                DROP terms_accepted_at,
                DROP terms_accepted
            SQL);
    }
}
