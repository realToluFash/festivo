<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261210210000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'An Owner turns the assistant off for their organisation, on for every organisation until then; a turn refused before any provider was asked records no provider or model (sc-3991).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE organisations
                ADD assistant_on BOOLEAN DEFAULT true NOT NULL
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions
                ALTER provider DROP NOT NULL,
                ALTER model    DROP NOT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            DELETE FROM assistant_interactions
            WHERE provider IS NULL OR model IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions
                ALTER provider SET NOT NULL,
                ALTER model    SET NOT NULL
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE organisations
                DROP assistant_on
            SQL);
    }
}
