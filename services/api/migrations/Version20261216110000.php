<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261216110000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps the first time a guest saw each message on their page (sc-3978).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE guest_message_looks (
                message_id UUID NOT NULL REFERENCES guest_messages (id) ON DELETE CASCADE,
                guest_id UUID NOT NULL REFERENCES guests (id) ON DELETE CASCADE,
                seen_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (message_id, guest_id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_guest_message_look_guest ON guest_message_looks (guest_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE guest_message_looks');
    }
}
