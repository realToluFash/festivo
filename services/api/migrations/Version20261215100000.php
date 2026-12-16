<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261215100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keep untold table, menu and invitation link changes for the guests they affect (sc-4330).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE SEQUENCE change_notice_order');
        $this->addSql(<<<'SQL'
            CREATE TABLE event_change_notice_order (
                event_id UUID NOT NULL REFERENCES events (id) ON DELETE CASCADE,
                kind VARCHAR(16) NOT NULL,
                position BIGINT NOT NULL DEFAULT nextval('change_notice_order'),
                PRIMARY KEY (event_id, kind)
            )
            SQL);
        $this->addSql(<<<'SQL'
            CREATE TABLE guest_pending_notices (
                event_id UUID NOT NULL REFERENCES events (id) ON DELETE CASCADE,
                guest_id UUID NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
                kind     VARCHAR(16) NOT NULL,
                detail   TEXT DEFAULT NULL,
                position BIGINT NOT NULL DEFAULT nextval('change_notice_order'),
                PRIMARY KEY (event_id, guest_id, kind)
            )
            SQL);
        $this->addSql('CREATE INDEX guest_pending_notices_guest ON guest_pending_notices (guest_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE guest_pending_notices');
        $this->addSql('DROP TABLE event_change_notice_order');
        $this->addSql('DROP SEQUENCE change_notice_order');
    }
}
