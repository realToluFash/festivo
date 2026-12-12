<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return "Keeps Twilio's last SMS price for each country the unit costs do not list, and on each guest message the credits per segment its check showed (sc-148721).";
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE sms_price_reads (
                country       VARCHAR(2) NOT NULL,
                micro_dollars INT DEFAULT NULL,
                read_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (country)
            )
            SQL);
        $this->addSql("ALTER TABLE guest_messages ADD checked_rates JSONB DEFAULT '[]' NOT NULL");
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages DROP checked_rates');
        $this->addSql('DROP TABLE sms_price_reads');
    }
}
