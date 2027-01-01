<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261215091000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Telling guests a change (sc-4330): what each invited guest was last told of the event\'s days, start, venue and state, kept only once it differs from the event, and what the hosts dismissed from the untold banner. A change message keeps what it told each guest.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE guest_told (
                guest_id UUID NOT NULL,
                event_id UUID NOT NULL,
                details  JSONB NOT NULL,
                told_at  TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (guest_id)
            )
            SQL);
        $this->addSql('CREATE INDEX guest_told_event ON guest_told (event_id)');
        $this->addSql('ALTER TABLE guest_told ADD CONSTRAINT guest_told_guest FOREIGN KEY (guest_id) REFERENCES guests (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_told ADD CONSTRAINT guest_told_event_fk FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql(<<<'SQL'
            CREATE TABLE event_untold_dismissals (
                event_id     UUID NOT NULL,
                details      JSONB NOT NULL,
                dismissed_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (event_id)
            )
            SQL);
        $this->addSql('ALTER TABLE event_untold_dismissals ADD CONSTRAINT event_untold_dismissals_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_messages ADD change_details JSONB DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages DROP change_details');
        $this->addSql('DROP TABLE event_untold_dismissals');
        $this->addSql('DROP TABLE guest_told');
    }
}
