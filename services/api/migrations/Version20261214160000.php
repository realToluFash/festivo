<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261214160000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A contract\'s term starting cancels the card subscription it takes over from and refunds the days it covers (sc-170199): each card payment keeps the subscription and the stretch it pays for, and each cancel is kept until Paddle confirms it. A payment listed before has neither, and nothing of it is refunded.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE invoices
              ADD subscription_ref VARCHAR(255) DEFAULT NULL,
              ADD period_starts_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
              ADD period_ends_at   TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL
            SQL);
        $this->addSql('CREATE INDEX invoices_subscription ON invoices (subscription_ref)');
        $this->addSql(<<<'SQL'
            CREATE TABLE contract_card_cancels (
                id               UUID NOT NULL,
                contract_id      UUID NOT NULL,
                subscription_ref VARCHAR(255) NOT NULL,
                term_started_at  TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                confirmed_at     TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                refusal          TEXT DEFAULT NULL,
                staff_emailed_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX UNIQ_17DE567CF044D048 ON contract_card_cancels (subscription_ref)');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_17DE567C2576E0FD ON contract_card_cancels (contract_id)');
        $this->addSql('ALTER TABLE contract_card_cancels ADD CONSTRAINT FK_17DE567C2576E0FD FOREIGN KEY (contract_id) REFERENCES contracts (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE contract_card_cancels');
        $this->addSql('DROP INDEX invoices_subscription');
        $this->addSql(<<<'SQL'
            ALTER TABLE invoices
              DROP subscription_ref,
              DROP period_starts_at,
              DROP period_ends_at
            SQL);
    }
}
