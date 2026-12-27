<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Holds a staff sign-in attempt\'s 18-or-older confirmation for as long as the attempt is open (sc-206778).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE phone_sign_ins ADD adult_confirmed BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE phone_sign_ins DROP adult_confirmed');
    }
}
