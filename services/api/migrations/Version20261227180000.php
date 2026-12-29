<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261227180000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Drops the days whose assistant spend raised its alert: the line now repeats every hour (sc-215115).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('DROP TABLE assistant_spend_alerts');
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE assistant_spend_alerts (
                day DATE NOT NULL,
                PRIMARY KEY (day)
            )
            SQL);
    }
}
