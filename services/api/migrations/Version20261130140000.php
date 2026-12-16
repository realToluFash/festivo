<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261130140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A person on the staff marks a shift they can\'t make from their own link (sc-112434).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE shift_absences (
                id              UUID NOT NULL,
                shift_id        UUID NOT NULL,
                staff_member_id UUID NOT NULL,
                marked_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX IDX_D074775BBB70BC0E ON shift_absences (shift_id)');
        $this->addSql('CREATE INDEX IDX_D074775B44DB03B1 ON shift_absences (staff_member_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_shift_absence ON shift_absences (shift_id, staff_member_id)');
        $this->addSql('ALTER TABLE shift_absences ADD CONSTRAINT FK_D074775BBB70BC0E FOREIGN KEY (shift_id) REFERENCES staff_shifts (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE shift_absences ADD CONSTRAINT FK_D074775B44DB03B1 FOREIGN KEY (staff_member_id) REFERENCES staff_members (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE shift_absences');
    }
}
