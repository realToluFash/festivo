<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261209130000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'The order each section of the room gets its trays, set by the floor lead (sc-36033).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE service_queues (
                id            UUID NOT NULL,
                places        JSON NOT NULL,
                version       INT NOT NULL,
                changed_at    TIMESTAMP(3) WITHOUT TIME ZONE DEFAULT NULL,
                event_id      UUID NOT NULL,
                section_id    UUID NOT NULL,
                changed_by_id UUID DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX UNIQ_F10D07A0D823E37A ON service_queues (section_id)');
        $this->addSql('CREATE INDEX IDX_F10D07A071F7E88B ON service_queues (event_id)');
        $this->addSql('CREATE INDEX IDX_F10D07A0828AD0A0 ON service_queues (changed_by_id)');
        $this->addSql('ALTER TABLE service_queues ADD CONSTRAINT FK_F10D07A071F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_queues ADD CONSTRAINT FK_F10D07A0D823E37A FOREIGN KEY (section_id) REFERENCES seating_sections (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_queues ADD CONSTRAINT FK_F10D07A0828AD0A0 FOREIGN KEY (changed_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE service_queues');
    }
}
