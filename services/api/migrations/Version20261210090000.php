<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261210090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'An item run out for the event, its standing choice, and what each guest gets instead (sc-59384).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE service_items
                ADD run_outs       JSON DEFAULT '[]' NOT NULL,
                ADD standing       JSON DEFAULT NULL,
                ADD waiting_guests JSON DEFAULT '[]' NOT NULL,
                ADD raised_at      TIMESTAMP(3) WITHOUT TIME ZONE DEFAULT NULL
            SQL);

        $this->addSql(<<<'SQL'
            CREATE TABLE service_replacements (
                id        UUID NOT NULL,
                event_id  UUID NOT NULL,
                course_id UUID NOT NULL,
                guest_id  UUID NOT NULL,
                item_key  VARCHAR(240) NOT NULL,
                with_key  VARCHAR(240) DEFAULT NULL,
                with_name VARCHAR(240) DEFAULT NULL,
                plates    JSON NOT NULL,
                bulk      BOOLEAN NOT NULL,
                at        TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL,
                by_id     UUID DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_service_replacement_event ON service_replacements (event_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_service_replacement ON service_replacements (course_id, guest_id, item_key)');
        $this->addSql('CREATE INDEX IDX_52FFC794591CC992 ON service_replacements (course_id)');
        $this->addSql('CREATE INDEX IDX_52FFC7949A4AA658 ON service_replacements (guest_id)');
        $this->addSql('CREATE INDEX IDX_52FFC794AAE72004 ON service_replacements (by_id)');
        $this->addSql('ALTER TABLE service_replacements ADD CONSTRAINT FK_52FFC79471F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_replacements ADD CONSTRAINT FK_52FFC794591CC992 FOREIGN KEY (course_id) REFERENCES menu_courses (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_replacements ADD CONSTRAINT FK_52FFC7949A4AA658 FOREIGN KEY (guest_id) REFERENCES guests (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_replacements ADD CONSTRAINT FK_52FFC794AAE72004 FOREIGN KEY (by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE service_replacements');
        $this->addSql(<<<'SQL'
            ALTER TABLE service_items
                DROP run_outs,
                DROP standing,
                DROP waiting_guests,
                DROP raised_at
            SQL);
    }
}
