<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261208090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps a share link\'s seed, so Send again can show its token, and its maker\'s language for its preview (sc-1300).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE budget_share_links ADD seed VARCHAR(64) DEFAULT NULL');
        $this->addSql(<<<'SQL'
            ALTER TABLE budget_share_links ADD language VARCHAR(8) NOT NULL DEFAULT 'en'
            SQL);
        $this->addSql('ALTER TABLE budget_share_links ALTER language DROP DEFAULT');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE budget_share_links DROP language');
        $this->addSql('ALTER TABLE budget_share_links DROP seed');
    }
}
