<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261207090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Each text of a person\'s own link (sc-77904), with what their Link column read before it moved it to Link sent. A new table: no row predates it.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE staff_link_texts (
                id UUID NOT NULL,
                staff_member_id UUID NOT NULL,
                sent_by_id UUID DEFAULT NULL,
                state VARCHAR(16) NOT NULL,
                queued_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                settled_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                before_status VARCHAR(16) DEFAULT NULL,
                before_by_id UUID DEFAULT NULL,
                before_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_staff_link_texts_entry ON staff_link_texts (staff_member_id, queued_at)');
        $this->addSql('CREATE INDEX IDX_57DC5FB044DB03B1 ON staff_link_texts (staff_member_id)');
        $this->addSql('CREATE INDEX IDX_57DC5FB0A45BB98C ON staff_link_texts (sent_by_id)');
        $this->addSql('CREATE INDEX IDX_57DC5FB067FAAC54 ON staff_link_texts (before_by_id)');
        $this->addSql('ALTER TABLE staff_link_texts ADD CONSTRAINT FK_57DC5FB044DB03B1 FOREIGN KEY (staff_member_id) REFERENCES staff_members (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE staff_link_texts ADD CONSTRAINT FK_57DC5FB0A45BB98C FOREIGN KEY (sent_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE staff_link_texts ADD CONSTRAINT FK_57DC5FB067FAAC54 FOREIGN KEY (before_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE staff_link_texts');
    }
}
