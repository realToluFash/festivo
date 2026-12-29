<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261216111000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Identifies the link used for a guest-page message without storing the credential (sc-3978).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE inbound_messages ADD page_token_hash VARCHAR(64) DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE inbound_messages DROP page_token_hash');
    }
}
