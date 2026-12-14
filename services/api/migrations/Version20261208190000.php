<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261208190000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Each change notice texted to a person on the staff, with what it told them and what they had been told before (sc-96965).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE shift_texts (
                id UUID NOT NULL,
                staff_member_id UUID NOT NULL,
                delivery_id UUID NOT NULL,
                state VARCHAR(16) NOT NULL,
                reason VARCHAR(32) DEFAULT NULL,
                code VARCHAR(16) DEFAULT NULL,
                told_before JSON DEFAULT NULL,
                print_before TEXT DEFAULT NULL,
                told_after JSON DEFAULT NULL,
                print_after TEXT DEFAULT NULL,
                created_at TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                settled_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX UNIQ_15DBF5E112136921 ON shift_texts (delivery_id)');
        $this->addSql('CREATE INDEX idx_shift_texts_entry ON shift_texts (staff_member_id, created_at)');
        $this->addSql('ALTER TABLE shift_texts ADD CONSTRAINT FK_15DBF5E144DB03B1 FOREIGN KEY (staff_member_id) REFERENCES staff_members (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE shift_texts');
    }
}
