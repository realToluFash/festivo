<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261206090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Auto-seat by group (sc-4019): one proposal per event, and the chairs it proposes, apart from the seat assignments so a proposed chair stays free.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE seat_proposals (
                id               UUID NOT NULL,
                event_id         UUID NOT NULL,
                plan_id          UUID NOT NULL,
                proposed_by_name VARCHAR(200) NOT NULL,
                proposed_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                left_over        JSON NOT NULL,
                stamps           JSON NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX UNIQ_A2C974E671F7E88B ON seat_proposals (event_id)');
        $this->addSql('CREATE INDEX IDX_A2C974E6E899029B ON seat_proposals (plan_id)');
        $this->addSql('ALTER TABLE seat_proposals ADD CONSTRAINT FK_A2C974E671F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE seat_proposals ADD CONSTRAINT FK_A2C974E6E899029B FOREIGN KEY (plan_id) REFERENCES seating_plans (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE proposed_seats (
                id          UUID NOT NULL,
                proposal_id UUID NOT NULL,
                table_id    UUID NOT NULL,
                seat        SMALLINT NOT NULL,
                guest_id    UUID NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_proposed_seat_guest ON proposed_seats (proposal_id, guest_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_proposed_seat_chair ON proposed_seats (proposal_id, table_id, seat)');
        $this->addSql('CREATE INDEX IDX_CFB0DE6CF4792058 ON proposed_seats (proposal_id)');
        $this->addSql('CREATE INDEX IDX_CFB0DE6CECFF285C ON proposed_seats (table_id)');
        $this->addSql('CREATE INDEX IDX_CFB0DE6C9A4AA658 ON proposed_seats (guest_id)');
        $this->addSql('ALTER TABLE proposed_seats ADD CONSTRAINT FK_CFB0DE6CF4792058 FOREIGN KEY (proposal_id) REFERENCES seat_proposals (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE proposed_seats ADD CONSTRAINT FK_CFB0DE6CECFF285C FOREIGN KEY (table_id) REFERENCES seating_tables (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE proposed_seats ADD CONSTRAINT FK_CFB0DE6C9A4AA658 FOREIGN KEY (guest_id) REFERENCES guests (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE proposed_seats');
        $this->addSql('DROP TABLE seat_proposals');
    }
}
