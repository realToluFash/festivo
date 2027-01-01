<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261222120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps the first US subscription payment alert and its delivery state (sc-201645).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE first_us_subscription_alerts (
                singleton    BOOLEAN PRIMARY KEY CHECK (singleton),
                payment_date DATE,
                event_id     UUID NOT NULL DEFAULT gen_random_uuid(),
                handled      BOOLEAN NOT NULL DEFAULT FALSE,
                CHECK (handled OR payment_date IS NOT NULL)
            )
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE first_us_subscription_alerts');
    }
}
