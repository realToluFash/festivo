<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261203090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A contract keeps the Idempotency-Key it was saved under, so the same save sent again issues no second invoice (sc-121133).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE contracts ADD save_key VARCHAR(255) DEFAULT NULL');
        $this->addSql('ALTER TABLE contracts ADD save_fingerprint VARCHAR(64) DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX uniq_contract_save_key ON contracts (agent_id, save_key)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX uniq_contract_save_key');
        $this->addSql('ALTER TABLE contracts DROP save_key');
        $this->addSql('ALTER TABLE contracts DROP save_fingerprint');
    }
}
