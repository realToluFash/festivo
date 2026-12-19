<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261214000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps each guest the hosts marked as told about a message, by whom and when (sc-3966).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE guest_message_tolds (
                id             UUID NOT NULL,
                message_id     UUID NOT NULL,
                guest_id       UUID NOT NULL,
                marked_by_id   UUID DEFAULT NULL,
                marked_by_name VARCHAR(255) NOT NULL,
                marked_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_guest_message_told ON guest_message_tolds (message_id, guest_id)');
        $this->addSql('CREATE INDEX IDX_8AC50235537A1329 ON guest_message_tolds (message_id)');
        $this->addSql('CREATE INDEX IDX_8AC502359A4AA658 ON guest_message_tolds (guest_id)');
        $this->addSql('CREATE INDEX IDX_8AC5023561703BF ON guest_message_tolds (marked_by_id)');
        $this->addSql('ALTER TABLE guest_message_tolds ADD CONSTRAINT FK_8AC50235537A1329 FOREIGN KEY (message_id) REFERENCES guest_messages (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_message_tolds ADD CONSTRAINT FK_8AC502359A4AA658 FOREIGN KEY (guest_id) REFERENCES guests (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_message_tolds ADD CONSTRAINT FK_8AC5023561703BF FOREIGN KEY (marked_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE guest_message_tolds');
    }
}
