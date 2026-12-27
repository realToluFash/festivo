<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225190000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Lets the fixed retention run erase who did what during an event\'s service (sc-207713).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events ADD service_attribution_erased_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql("ALTER TABLE guest_data_retentions ADD run_service_event_ids JSONB DEFAULT '[]' NOT NULL");
        $this->addSql('ALTER TABLE guest_requests ALTER raised_by_id DROP NOT NULL');
        $this->addSql('ALTER TABLE service_trays ALTER waiter_id DROP NOT NULL');
        $this->addSql('ALTER TABLE service_steps ALTER by_id DROP NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DELETE FROM service_steps WHERE by_id IS NULL');
        $this->addSql('ALTER TABLE service_steps ALTER by_id SET NOT NULL');
        $this->addSql('DELETE FROM service_trays WHERE waiter_id IS NULL');
        $this->addSql('ALTER TABLE service_trays ALTER waiter_id SET NOT NULL');
        $this->addSql('DELETE FROM guest_requests WHERE raised_by_id IS NULL');
        $this->addSql('ALTER TABLE guest_requests ALTER raised_by_id SET NOT NULL');
        $this->addSql('ALTER TABLE guest_data_retentions DROP run_service_event_ids');
        $this->addSql('ALTER TABLE events DROP service_attribution_erased_at');
    }
}
