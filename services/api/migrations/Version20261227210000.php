<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261227210000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps the moves of guests seated from a list for 24 hours, by the key they were sent with (sc-214481).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE seating_list_saves (
                id          UUID NOT NULL,
                plan_id     UUID NOT NULL REFERENCES seating_plans (id) ON DELETE CASCADE,
                saved_by_id UUID DEFAULT NULL REFERENCES users (id) ON DELETE SET NULL,
                token       VARCHAR(36) NOT NULL,
                fingerprint VARCHAR(64) NOT NULL,
                moves       JSON NOT NULL,
                apart       BOOLEAN NOT NULL,
                saved_at    TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_seating_list_save ON seating_list_saves (plan_id, saved_by_id, token)');
        $this->addSql('CREATE INDEX idx_seating_list_save_plan ON seating_list_saves (plan_id)');
        $this->addSql('CREATE INDEX idx_seating_list_save_user ON seating_list_saves (saved_by_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE seating_list_saves');
    }
}
