<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261227140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps each UTC day whose assistant spend has raised its alert, so it raises one (sc-80909).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE assistant_spend_alerts (
                day DATE NOT NULL,
                PRIMARY KEY (day)
            )
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE assistant_spend_alerts');
    }
}
