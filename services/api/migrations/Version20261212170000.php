<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;
use RuntimeException;

final class Version20261212170000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Who accepted the Terms for an organisation, with their name and contact as taken, is a record of its own that outlives their account and the organisation (sc-154600).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE terms_acceptances (
                id                UUID NOT NULL,
                organisation_id   UUID NOT NULL,
                accepted_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                effective_on      DATE NOT NULL,
                account_id        UUID DEFAULT NULL,
                name              VARCHAR(720) DEFAULT NULL,
                email_address     VARCHAR(180) DEFAULT NULL,
                phone_number      VARCHAR(32) DEFAULT NULL,
                taken_at          TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                organisation_name VARCHAR(400) DEFAULT NULL,
                purged_at         TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_terms_acceptance_organisation ON terms_acceptances (organisation_id)');
        $this->addSql('CREATE INDEX idx_terms_acceptance_email ON terms_acceptances (email_address)');
        $this->addSql('CREATE INDEX idx_terms_acceptance_phone ON terms_acceptances (phone_number)');

        $this->addSql(<<<'SQL'
            INSERT INTO terms_acceptances (id, organisation_id, accepted_at, effective_on, account_id, name, email_address, phone_number, taken_at)
            SELECT gen_random_uuid(),
                   o.id,
                   o.terms_accepted_at,
                   o.terms_accepted,
                   u.id,
                   u.name,
                   e.address,
                   CASE WHEN e.address IS NULL THEN p.number END,
                   CASE WHEN u.id IS NOT NULL THEN NOW() AT TIME ZONE 'UTC' END
            FROM   organisations o
            LEFT JOIN users u ON u.id = o.terms_accepted_by_id
            LEFT JOIN email_addresses e ON e.user_id = u.id AND e.is_primary
            LEFT JOIN phone_numbers p ON p.user_id = u.id AND p.is_primary
            WHERE  o.terms_accepted_at IS NOT NULL
            SQL);

        $this->addSql('ALTER TABLE organisations DROP CONSTRAINT FK_D7E459ACABE9F7E7');
        $this->addSql('DROP INDEX IDX_D7E459ACABE9F7E7');
        $this->addSql(<<<'SQL'
            ALTER TABLE organisations
                DROP terms_accepted_by_id,
                DROP terms_accepted_at,
                DROP terms_accepted
            SQL);
    }

    public function down(Schema $schema): void
    {
        throw new RuntimeException('Dropping the records would lose the only copy of who accepted the Terms for an organisation purged since, or with an account deleted since.');
    }
}
