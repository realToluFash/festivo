<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261202180000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A cue link for each owner name of an event\'s schedule, compared ignoring case and extra spaces, kept once replaced so its page can say it no longer works (sc-3896).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE cue_links (
                id           UUID NOT NULL,
                event_id     UUID NOT NULL,
                owner_key    VARCHAR(480) NOT NULL,
                seed         VARCHAR(64) NOT NULL,
                token_hash   VARCHAR(64) NOT NULL,
                replaced_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                created_at   TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at   TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_cue_link_token_hash ON cue_links (token_hash)');
        $this->addSql('CREATE UNIQUE INDEX uniq_cue_link_owner ON cue_links (event_id, owner_key) WHERE (replaced_at IS NULL)');
        $this->addSql('CREATE INDEX IDX_54A1B95E71F7E88B ON cue_links (event_id)');
        $this->addSql('ALTER TABLE cue_links ADD CONSTRAINT FK_54A1B95E71F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE cue_links');
    }
}
