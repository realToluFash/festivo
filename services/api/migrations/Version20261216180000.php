<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261216180000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add opaque WhatsApp answer references to invitation deliveries (sc-46343).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE notification_deliveries
                ADD COLUMN whatsapp_no_reference VARCHAR(32) DEFAULT NULL,
                ADD COLUMN whatsapp_maybe_reference VARCHAR(32) DEFAULT NULL
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_delivery_whatsapp_no ON notification_deliveries (whatsapp_no_reference)');
        $this->addSql('CREATE UNIQUE INDEX uniq_delivery_whatsapp_maybe ON notification_deliveries (whatsapp_maybe_reference)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE notification_deliveries
                DROP COLUMN whatsapp_no_reference,
                DROP COLUMN whatsapp_maybe_reference
            SQL);
    }
}
