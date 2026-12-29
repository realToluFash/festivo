<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261218200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Widens a guest\'s reply source for the WhatsApp reminder\'s button and link (sc-187551).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guests ALTER reply_source TYPE VARCHAR(32)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE guests
               SET reply_source = CASE reply_source WHEN 'whatsAppReminderButton' THEN 'whatsAppButton' ELSE 'whatsAppLink' END
             WHERE reply_source IN ('whatsAppReminderButton', 'whatsAppReminderLink')
            SQL);
        $this->addSql('ALTER TABLE guests ALTER reply_source TYPE VARCHAR(16)');
    }
}
