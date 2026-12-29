<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261202161000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A contract\'s invoice takes its status from its listed invoice alone, which stays unlisted rather than removed (sc-118532).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE invoices ALTER status DROP NOT NULL');
        $this->addSql('ALTER TABLE contract_invoices DROP status');
        $this->addSql('ALTER TABLE contract_invoices DROP provider_updated_at');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE contract_invoices ADD provider_updated_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE contract_invoices ADD status VARCHAR(20) NOT NULL DEFAULT \'due\'');
        $this->addSql('ALTER TABLE contract_invoices ALTER status DROP DEFAULT');
        $this->addSql('DELETE FROM invoices WHERE status IS NULL');
        $this->addSql('ALTER TABLE invoices ALTER status SET NOT NULL');
    }
}
