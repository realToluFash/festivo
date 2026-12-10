<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261209210000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'When a station Team added As well ends, and who last moved each person between stations (sc-36034).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE staff_members ADD as_well_until TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE staff_members ADD stations_by_id UUID DEFAULT NULL');
        $this->addSql('CREATE INDEX IDX_1916C549E7208C96 ON staff_members (stations_by_id)');
        $this->addSql('ALTER TABLE staff_members ADD CONSTRAINT FK_1916C549E7208C96 FOREIGN KEY (stations_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE staff_members DROP CONSTRAINT FK_1916C549E7208C96');
        $this->addSql('ALTER TABLE staff_members DROP stations_by_id');
        $this->addSql('ALTER TABLE staff_members DROP as_well_until');
    }
}
