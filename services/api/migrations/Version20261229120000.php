<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261229120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return "Each organisation's SES tenant, and when an email soft bounced, so a repeated report counts once (sc-218916).";
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE organisations ADD mail_tenant VARCHAR(64) DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX uniq_organisation_mail_tenant ON organisations (mail_tenant)');
        $this->addSql('ALTER TABLE notification_deliveries ADD soft_bounced_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE notification_deliveries DROP soft_bounced_at');
        $this->addSql('DROP INDEX uniq_organisation_mail_tenant');
        $this->addSql('ALTER TABLE organisations DROP mail_tenant');
    }
}
