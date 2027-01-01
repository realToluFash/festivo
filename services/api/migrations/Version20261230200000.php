<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261230200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps a plan bought while read-only beside the Free subscription until its own payment is confirmed (sc-220799).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE subscriptions ADD unconfirmed_purchase JSON DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE subscriptions DROP unconfirmed_purchase');
    }
}
