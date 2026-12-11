<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A schedule item keeps its place among the items on its track that start with it, as Move put them (sc-3894). Every item starts at 0, so ties still go by id and each schedule keeps the order it shows today.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE schedule_items ADD tie_order INT DEFAULT 0 NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE schedule_items DROP tie_order');
    }
}
