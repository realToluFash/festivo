<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261220160000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Records where a new organisation came from, with no backfill for existing rows (sc-173294).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE pending_registrations ADD registration_source VARCHAR(8) DEFAULT NULL');
        $this->addSql('ALTER TABLE users ADD registration_source VARCHAR(8) DEFAULT NULL');
        $this->addSql(<<<'SQL'
            ALTER TABLE organisations
                ADD first_source VARCHAR(8) DEFAULT NULL,
                ADD CONSTRAINT organisations_first_source_allowed
                    CHECK (first_source IN ('meta-a', 'meta-b', 'meta-c', 'meta', 'referral', 'email', 'email-co'))
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE organisations
                DROP CONSTRAINT organisations_first_source_allowed,
                DROP COLUMN first_source
            SQL);
        $this->addSql('ALTER TABLE users DROP COLUMN registration_source');
        $this->addSql('ALTER TABLE pending_registrations DROP COLUMN registration_source');
    }
}
