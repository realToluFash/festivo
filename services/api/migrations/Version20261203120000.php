<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261203120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Each contract save is written before Paddle is asked, so the hourly run cancels the invoice of one Soirely did not keep (sc-121152).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE contract_saves (
                id                  UUID NOT NULL,
                organisation_id     UUID NOT NULL,
                billing_account_id  UUID NOT NULL,
                began_at            TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                settled_at          TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_contract_save_open ON contract_saves (settled_at, began_at)');
        $this->addSql('CREATE INDEX IDX_3931CAC69E6B1585 ON contract_saves (organisation_id)');
        $this->addSql('CREATE INDEX IDX_3931CAC6170C302B ON contract_saves (billing_account_id)');
        $this->addSql('ALTER TABLE contract_saves ADD CONSTRAINT FK_3931CAC69E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE contract_saves ADD CONSTRAINT FK_3931CAC6170C302B FOREIGN KEY (billing_account_id) REFERENCES billing_accounts (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE contract_saves');
    }
}
