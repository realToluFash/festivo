<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261129150000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'The stage, dance floor, bar, exits, pillars and named areas in a seating plan, and the chairs at a table left as wheelchair spaces (sc-4010).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE seating_features (
                id            UUID NOT NULL,
                plan_id       UUID NOT NULL,
                kind          VARCHAR(16) NOT NULL,
                name          VARCHAR(160) DEFAULT NULL,
                shape         VARCHAR(16) NOT NULL,
                width_cm      INT NOT NULL,
                length_cm     INT NOT NULL,
                rotation      SMALLINT NOT NULL,
                x_cm          INT NOT NULL,
                y_cm          INT NOT NULL,
                changed_by_id UUID DEFAULT NULL,
                version       INT DEFAULT 1 NOT NULL,
                created_at    TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at    TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX IDX_F358B6E8E899029B ON seating_features (plan_id)');
        $this->addSql('CREATE INDEX IDX_F358B6E8828AD0A0 ON seating_features (changed_by_id)');
        $this->addSql('ALTER TABLE seating_features ADD CONSTRAINT FK_F358B6E8E899029B FOREIGN KEY (plan_id) REFERENCES seating_plans (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE seating_features ADD CONSTRAINT FK_F358B6E8828AD0A0 FOREIGN KEY (changed_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql("ALTER TABLE seating_tables ADD wheelchair_spaces JSON DEFAULT '[]' NOT NULL");
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE seating_tables DROP wheelchair_spaces');
        $this->addSql('DROP TABLE seating_features');
    }
}
