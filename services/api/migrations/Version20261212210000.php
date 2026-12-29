<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212210000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Who was on which station and when, so How service went lists everyone who worked a section after they have left it (sc-4029).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE station_spells (
                id         UUID NOT NULL,
                person_id  UUID NOT NULL,
                station_id UUID NOT NULL,
                since      TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL,
                until      TIMESTAMP(3) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX IDX_47351CBD217BBB47 ON station_spells (person_id)');
        $this->addSql('CREATE INDEX IDX_47351CBD21BDB235 ON station_spells (station_id)');
        $this->addSql('ALTER TABLE station_spells ADD CONSTRAINT FK_47351CBD217BBB47 FOREIGN KEY (person_id) REFERENCES staff_members (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE station_spells ADD CONSTRAINT FK_47351CBD21BDB235 FOREIGN KEY (station_id) REFERENCES staff_stations (id) ON DELETE CASCADE NOT DEFERRABLE');

        // When they were put on it was never kept, so a spell open now counts from when they joined the roster.
        $this->addSql(<<<'SQL'
            INSERT INTO station_spells (id, person_id, station_id, since, until)
            SELECT gen_random_uuid(), m.id, m.station_id, m.created_at, NULL
            FROM   staff_members m
            WHERE  m.station_id IS NOT NULL
            UNION ALL
            SELECT gen_random_uuid(), m.id, m.as_well_station_id, m.created_at, m.as_well_until
            FROM   staff_members m
            WHERE  m.as_well_station_id IS NOT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE station_spells');
    }
}
