<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213240000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A guest message sent again to a guest it did not reach is a send of its own, so its round joins the delivery\'s idempotency key (sc-3966).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE notification_deliveries ADD round SMALLINT DEFAULT 0 NOT NULL');
        $this->addSql('DROP INDEX uniq_notification_delivery_idempotency');
        $this->addSql('CREATE UNIQUE INDEX uniq_notification_delivery_idempotency ON notification_deliveries (type, source_id, recipient_kind, recipient_id, channel, round)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX uniq_notification_delivery_idempotency');
        $this->addSql('DELETE FROM notification_deliveries WHERE round > 0');
        $this->addSql('CREATE UNIQUE INDEX uniq_notification_delivery_idempotency ON notification_deliveries (type, source_id, recipient_kind, recipient_id, channel)');
        $this->addSql('ALTER TABLE notification_deliveries DROP round');
    }
}
