<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261224160000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps what the end of a payment\'s cancellation route was worked out from (sc-201662).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE invoices ADD cancellation_window JSON DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE invoices DROP cancellation_window');
    }
}
