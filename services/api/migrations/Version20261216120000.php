<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261216120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps on each event whether Reminders to answer go by SMS as well: off by default, and on for every event already published, so a reminder its guests already get does not stop part way; and on each guest message whether its check ticked them on, which it does once it goes (sc-163997).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events ADD answer_reminder_texts BOOLEAN DEFAULT false NOT NULL');
        $this->addSql(<<<'SQL'
            UPDATE events
            SET answer_reminder_texts = true
            WHERE status <> 'draft'
            SQL);
        $this->addSql('ALTER TABLE guest_messages ADD reminders_by_sms BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages DROP reminders_by_sms');
        $this->addSql('ALTER TABLE events DROP answer_reminder_texts');
    }
}
