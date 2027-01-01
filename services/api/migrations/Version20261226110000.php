<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261226110000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Lets the fixed retention run erase who recorded arrivals and added guests at the door (sc-210692).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events ADD door_attribution_erased_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql("ALTER TABLE guest_data_retentions ADD run_door_event_ids JSONB DEFAULT '[]' NOT NULL");
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_data_retentions DROP run_door_event_ids');
        $this->addSql('ALTER TABLE events DROP door_attribution_erased_at');
    }
}
