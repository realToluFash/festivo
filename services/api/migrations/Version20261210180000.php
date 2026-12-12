<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261210180000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A turn records whether it delivered a proposal, the usage record it was charged on, and what then happened to the proposal (sc-3989).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions
                ADD delivered_proposal   BOOLEAN DEFAULT false NOT NULL,
                ADD usage_record_id      UUID DEFAULT NULL,
                ADD proposal_outcome     VARCHAR(20) DEFAULT NULL,
                ADD proposal_outcome_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions
                DROP delivered_proposal,
                DROP usage_record_id,
                DROP proposal_outcome,
                DROP proposal_outcome_at
            SQL);
    }
}
