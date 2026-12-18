<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261218100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps on each event whether Reminders to answer go by WhatsApp as well, off for every event, published or not; and on each guest message whether its check ticked them on, which it does once it goes (sc-181859).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events ADD answer_reminder_whatsapp BOOLEAN DEFAULT false NOT NULL');
        $this->addSql('ALTER TABLE guest_messages ADD reminders_by_whatsapp BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages DROP reminders_by_whatsapp');
        $this->addSql('ALTER TABLE events DROP answer_reminder_whatsapp');
    }
}
