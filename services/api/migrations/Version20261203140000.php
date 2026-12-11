<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261203140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Each waiter keeps their own plates per trip for the rest of an event (sc-1361).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE service_plates_per_trip (
                id         UUID NOT NULL,
                event_id   UUID NOT NULL,
                waiter_id  UUID NOT NULL,
                plates     SMALLINT NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_plates_per_trip_waiter ON service_plates_per_trip (event_id, waiter_id)');
        $this->addSql('CREATE INDEX IDX_EEFCA89871F7E88B ON service_plates_per_trip (event_id)');
        $this->addSql('CREATE INDEX IDX_EEFCA898E9F3D07E ON service_plates_per_trip (waiter_id)');
        $this->addSql('ALTER TABLE service_plates_per_trip ADD CONSTRAINT FK_EEFCA89871F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_plates_per_trip ADD CONSTRAINT FK_EEFCA898E9F3D07E FOREIGN KEY (waiter_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE service_plates_per_trip');
    }
}
