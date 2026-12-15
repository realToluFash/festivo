<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;
use RuntimeException;

final class Version20261215090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Marks existing unpaid card invoices covered by a contract as Cancelled.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE invoices AS invoice
            SET    status = 'cancelled'
            FROM   contract_card_cancels AS cancellation
            JOIN   contracts AS contract ON contract.id = cancellation.contract_id
            JOIN   organisations AS organisation ON organisation.id = contract.organisation_id
            WHERE  invoice.subscription_ref = cancellation.subscription_ref
              AND  NOT invoice.contract
              AND  invoice.status IN ('due', 'failed')
              AND  (invoice.period_starts_at AT TIME ZONE 'UTC' AT TIME ZONE organisation.timezone)::date >= contract.starts_on
            SQL);
    }

    public function down(Schema $schema): void
    {
        throw new RuntimeException('The previous statuses of cancelled invoices cannot be recovered.');
    }
}
