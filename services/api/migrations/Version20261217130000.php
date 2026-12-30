<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261217130000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Track the cost and monthly cap of subsidised WhatsApp tap replies (sc-46367).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE whatsapp_subsidy_months (
                month       VARCHAR(7) NOT NULL,
                cap_reached BOOLEAN NOT NULL,
                PRIMARY KEY (month)
            )
            SQL);
        $this->addSql(<<<'SQL'
            CREATE TABLE whatsapp_subsidised_messages (
                delivery_id            UUID NOT NULL,
                organisation_id        UUID NOT NULL,
                country                VARCHAR(2) NOT NULL,
                month                  VARCHAR(7) NOT NULL,
                reserved_at            TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                reserved_micro_dollars INT NOT NULL,
                cost_micro_dollars     INT DEFAULT NULL,
                billed_category        VARCHAR(20) DEFAULT NULL,
                PRIMARY KEY (delivery_id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_whatsapp_subsidised_month ON whatsapp_subsidised_messages (month)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE whatsapp_subsidised_messages');
        $this->addSql('DROP TABLE whatsapp_subsidy_months');
    }
}
