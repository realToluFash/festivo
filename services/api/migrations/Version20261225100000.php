<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Finds the notices to an event\'s staff that can hold a mobile number without reading every notification (sc-207430).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE INDEX idx_scheduled_notification_staff_number
                ON scheduled_notifications (type)
                WHERE type = 'staff.link_text' OR type = 'staff.removed_from_event'
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX idx_scheduled_notification_staff_number');
    }
}
