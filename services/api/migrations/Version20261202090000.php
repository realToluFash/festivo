<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261202090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A tax ID keeps the country it was checked for and the provider\'s record of it, invoices are listed as the provider issued them, and an account nothing has been paid on bills in a currency the catalogue prices (sc-3940).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE billing_accounts
                ADD tax_id_country_code VARCHAR(2) DEFAULT NULL,
                ADD provider_tax_ref    VARCHAR(255) DEFAULT NULL
            SQL);
        $this->addSql(<<<'SQL'
            CREATE TABLE invoices (
                id                  UUID NOT NULL,
                billing_account_id  UUID NOT NULL,
                provider_ref        VARCHAR(255) NOT NULL,
                number              VARCHAR(64) NOT NULL,
                issued_at           TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                plan                VARCHAR(20) DEFAULT NULL,
                billing_interval    VARCHAR(10) DEFAULT NULL,
                credits             INT DEFAULT NULL,
                item_name           VARCHAR(255) DEFAULT NULL,
                contract            BOOLEAN NOT NULL,
                total               BIGINT NOT NULL,
                currency            VARCHAR(3) NOT NULL,
                status              VARCHAR(10) NOT NULL,
                provider_updated_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                created_at          TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at          TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX UNIQ_6A2F2F9549B24F6E ON invoices (provider_ref)');
        $this->addSql('CREATE INDEX IDX_6A2F2F95170C302B ON invoices (billing_account_id)');
        $this->addSql('CREATE INDEX invoices_account_issued ON invoices (billing_account_id, issued_at)');
        $this->addSql('ALTER TABLE invoices ADD CONSTRAINT FK_6A2F2F95170C302B FOREIGN KEY (billing_account_id) REFERENCES billing_accounts (id) ON DELETE CASCADE NOT DEFERRABLE');
        // The country table bills everyone outside the eurozone and the UK in USD; an account already paid on keeps its currency.
        $this->addSql(<<<'SQL'
            UPDATE billing_accounts
            SET    currency = 'USD'
            WHERE  currency NOT IN ('USD', 'EUR', 'GBP')
              AND  provider_customer_ref IS NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE invoices');
        $this->addSql(<<<'SQL'
            ALTER TABLE billing_accounts
                DROP tax_id_country_code,
                DROP provider_tax_ref
            SQL);
    }
}
