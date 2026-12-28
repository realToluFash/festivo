<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261226120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps which entries an audit log export counted, a page at a time, until its file is made (sc-211662).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE audit_export_pages (
                export_id UUID NOT NULL,
                page      INT NOT NULL,
                entry_ids JSONB NOT NULL,
                PRIMARY KEY (export_id, page)
            )
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE audit_export_pages
              ADD CONSTRAINT fk_audit_export_page_export
              FOREIGN KEY (export_id) REFERENCES audit_exports (id)
              ON DELETE CASCADE DEFERRABLE INITIALLY IMMEDIATE
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE audit_export_pages');
    }
}
