<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261209230000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Tell {client} (sc-37133): each consultation keeps what the client was first told, taken from what it holds now for those already booked, and each press of a way is counted.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE consultations
                ADD booked_starts_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD booked_time_zone VARCHAR(64) DEFAULT NULL,
                ADD booked_minutes   INT DEFAULT NULL,
                ADD booked_how       VARCHAR(16) DEFAULT NULL,
                ADD booked_place     VARCHAR(800) DEFAULT NULL,
                ADD booked_link      VARCHAR(2048) DEFAULT NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE consultations
               SET booked_starts_at = starts_at,
                   booked_time_zone = time_zone,
                   booked_minutes   = minutes,
                   booked_how       = how,
                   booked_place     = place,
                   booked_link      = link
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE consultations
                ALTER booked_starts_at SET NOT NULL,
                ALTER booked_time_zone SET NOT NULL,
                ALTER booked_minutes   SET NOT NULL,
                ALTER booked_how       SET NOT NULL
            SQL);
        $this->addSql(<<<'SQL'
            CREATE TABLE consultation_tellings (
                id               UUID NOT NULL,
                consultation_id  UUID NOT NULL,
                way              VARCHAR(16) NOT NULL,
                told             VARCHAR(16) NOT NULL,
                pressed_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_consultation_telling_consultation ON consultation_tellings (consultation_id)');
        $this->addSql('ALTER TABLE consultation_tellings ADD CONSTRAINT FK_CONSULTATION_TELLING_CONSULTATION FOREIGN KEY (consultation_id) REFERENCES consultations (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE consultation_tellings');
        $this->addSql(<<<'SQL'
            ALTER TABLE consultations
                DROP booked_starts_at,
                DROP booked_time_zone,
                DROP booked_minutes,
                DROP booked_how,
                DROP booked_place,
                DROP booked_link
            SQL);
    }
}
