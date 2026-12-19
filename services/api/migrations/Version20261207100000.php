<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261207100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Budget share links (sc-94): a link per row, its token kept only as a SHA-256 and its passphrase only as a slow hash. A new table, so nothing predates it.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE budget_share_links (
                id              UUID NOT NULL,
                event_id        UUID NOT NULL,
                scope           VARCHAR(16) NOT NULL,
                category        VARCHAR(16) DEFAULT NULL,
                payer_id        UUID DEFAULT NULL,
                token_hash      VARCHAR(64) NOT NULL,
                passphrase_hash VARCHAR(255) DEFAULT NULL,
                ends_on         DATE DEFAULT NULL,
                created_by_id   UUID DEFAULT NULL,
                created_by_name VARCHAR(255) NOT NULL,
                opens           INT NOT NULL,
                last_opened_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                revoked_at      TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                created_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_budget_share_link_token_hash ON budget_share_links (token_hash)');
        $this->addSql('CREATE INDEX idx_budget_share_link_event ON budget_share_links (event_id)');
        $this->addSql('CREATE INDEX idx_budget_share_link_payer ON budget_share_links (payer_id)');
        $this->addSql('CREATE INDEX idx_budget_share_link_created_by ON budget_share_links (created_by_id)');
        $this->addSql('ALTER TABLE budget_share_links ADD CONSTRAINT FK_BUDGET_SHARE_LINKS_EVENT FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE budget_share_links ADD CONSTRAINT FK_BUDGET_SHARE_LINKS_PAYER FOREIGN KEY (payer_id) REFERENCES payers (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE budget_share_links ADD CONSTRAINT FK_BUDGET_SHARE_LINKS_CREATED_BY FOREIGN KEY (created_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE budget_share_links');
    }
}
