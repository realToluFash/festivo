<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261209150000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'The reference each assistant conversation gave a guest, in place of their name (sc-3984).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE assistant_guest_references (
                id               UUID NOT NULL,
                user_id          UUID NOT NULL,
                session_id       VARCHAR(64) NOT NULL,
                reference        VARCHAR(16) NOT NULL,
                guest_id         UUID NOT NULL,
                event_id         UUID NOT NULL,
                organisation_id  UUID NOT NULL,
                created_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_assistant_guest_reference ON assistant_guest_references (user_id, session_id, reference)');
        $this->addSql('CREATE UNIQUE INDEX uniq_assistant_guest_reference_guest ON assistant_guest_references (user_id, session_id, guest_id)');
        $this->addSql('CREATE INDEX idx_assistant_guest_reference_created ON assistant_guest_references (created_at)');
        $this->addSql('CREATE INDEX idx_assistant_guest_reference_organisation ON assistant_guest_references (organisation_id)');
        $this->addSql('CREATE INDEX idx_assistant_guest_reference_event ON assistant_guest_references (event_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE assistant_guest_references');
    }
}
