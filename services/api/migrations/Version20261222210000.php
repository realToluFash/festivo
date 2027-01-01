<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261222210000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps that WhatsApp could not deliver a phone code, for the open code screen (sc-201615).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE verification_challenges
                ADD whats_app_failed BOOLEAN DEFAULT FALSE NOT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE verification_challenges DROP whats_app_failed');
    }
}
