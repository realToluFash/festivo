<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261223130000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps the request key with a guest so retrying an add keeps one party (sc-202200).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guests
                ADD add_key         VARCHAR(100) DEFAULT NULL,
                ADD add_fingerprint VARCHAR(64) DEFAULT NULL
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_guest_add_key ON guests (event_id, added_by_id, add_key) WHERE (add_key IS NOT NULL)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX uniq_guest_add_key');
        $this->addSql(<<<'SQL'
            ALTER TABLE guests
                DROP add_key,
                DROP add_fingerprint
            SQL);
    }
}
