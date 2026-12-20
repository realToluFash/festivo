<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261216140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keep the price agreed when Solo or Agency was purchased (sc-181855).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE subscriptions ADD purchased_price JSON DEFAULT NULL');
        $this->addSql(<<<'SQL'
            WITH sold AS (
                SELECT s.id, a.country_code, a.currency,
                       v.terms -> s.plan -> 'prices' -> a.currency AS amounts
                FROM subscriptions s
                JOIN billing_accounts a ON a.id = s.billing_account_id
                JOIN catalogue_versions v ON v.id = s.catalogue_version_id
                WHERE s.plan IN ('solo', 'agency')
                  AND s.source = 'paddle'
                  AND s.billing_interval IS NOT NULL
            )
            UPDATE subscriptions s
            SET purchased_price = json_build_object(
                'country', sold.country_code,
                'currency', sold.currency,
                'month', sold.amounts -> 'month',
                'year', sold.amounts -> 'year'
            )
            FROM sold
            WHERE s.id = sold.id
              AND sold.amounts ->> 'month' IS NOT NULL
              AND sold.amounts ->> 'year' IS NOT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE subscriptions DROP purchased_price');
    }
}
