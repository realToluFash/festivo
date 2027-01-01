<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;
use RuntimeException;

final class Version20261228090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps no provider text as why an email to a member failed: a listed reason, or that delivery failed (sc-217316).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE notification_deliveries
            SET    last_error = 'delivery failed'
            WHERE  recipient_kind = 'member'
              AND  channel = 'email'
              AND  last_error NOT IN (
                       'delivery failed',
                       'address suppressed',
                       'No email address.',
                       'code expired',
                       'no longer due',
                       'no longer in the audience',
                       'nothing sends email yet',
                       'the event no longer takes it',
                       'too late',
                       'unregistered type'
                   )
              AND  last_error !~ '^provider [0-9]{2,4}$'
            SQL);
    }

    public function down(Schema $schema): void
    {
        throw new RuntimeException('The provider text it replaced is gone, and may not be kept again.');
    }
}
