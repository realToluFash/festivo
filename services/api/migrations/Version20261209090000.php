<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261209090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'When an enquiry was closed as lost, and when its client\'s details were erased; a name erased with them (sc-31235). A Lost enquiry from before takes its last change as its closing.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE enquiries
                ADD closed_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ADD erased_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ALTER client_name DROP NOT NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE enquiries
            SET    closed_at = changed_at
            WHERE  status = 'lost'
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE enquiries
            SET    client_name = ''
            WHERE  client_name IS NULL
            SQL);
        $this->addSql(<<<'SQL'
            ALTER TABLE enquiries
                DROP closed_at,
                DROP erased_at,
                ALTER client_name SET NOT NULL
            SQL);
    }
}
