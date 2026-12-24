<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261207120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A staff stop link (sc-77904): an organisation and the keyed hash of the number a staff text went to. A new table: no row predates it.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE staff_stop_links (
                id UUID NOT NULL,
                organisation_id UUID NOT NULL,
                address_hash VARCHAR(64) NOT NULL,
                created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_staff_stop_links_number ON staff_stop_links (organisation_id, address_hash)');
        $this->addSql('ALTER TABLE staff_stop_links ADD CONSTRAINT FK_BA325AFE9E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE staff_stop_links');
    }
}
