<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261201140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Changing plan: a subscription keeps the downgrade waiting for its period to end, and when Talk to us last sent a request (sc-3935).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE subscriptions
                ADD scheduled_plan VARCHAR(20) DEFAULT NULL,
                ADD scheduled_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD enquiry_sent_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE subscriptions
                DROP scheduled_plan,
                DROP scheduled_at,
                DROP enquiry_sent_at
            SQL);
    }
}
