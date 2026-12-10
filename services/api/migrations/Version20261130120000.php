<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261130120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A WhatsApp delivery keeps its credits\' reservation from the send until Meta\'s status names the category it billed (sc-110578).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE notification_deliveries ADD usage_reservation_id UUID DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE notification_deliveries DROP usage_reservation_id');
    }
}
