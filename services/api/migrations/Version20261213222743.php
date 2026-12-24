<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213222743 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A dish on an event\'s menu says where its Cost per cover came from: filled from the library\'s Last price, or left blank because the library priced it in another currency (sc-100). Dishes already on a menu get neither.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE menu_dishes ADD priced_in VARCHAR(3) DEFAULT NULL');
        $this->addSql('ALTER TABLE menu_dishes ADD cost_filled BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE menu_dishes DROP cost_filled');
        $this->addSql('ALTER TABLE menu_dishes DROP priced_in');
    }
}
