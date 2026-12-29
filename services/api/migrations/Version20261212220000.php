<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212220000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps on each guest message when Soirely first heard a page show its countdown, so its ten seconds run from then and a report again never moves them (sc-134137).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages ADD countdown_shown_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages DROP countdown_shown_at');
    }
}
