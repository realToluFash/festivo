<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261202180000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'One table for an event\'s replaceable no-sign-in links, by purpose and key: the room screens\' links move in from screen_links, and cue links (sc-3896) start there.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE event_links (
                id           UUID NOT NULL,
                event_id     UUID NOT NULL,
                purpose      VARCHAR(16) NOT NULL,
                link_key     VARCHAR(480) NOT NULL,
                seed         VARCHAR(64) NOT NULL,
                token_hash   VARCHAR(64) NOT NULL,
                replaced_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                created_at   TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at   TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql(<<<'SQL'
            INSERT INTO event_links (id, event_id, purpose, link_key, seed, token_hash, replaced_at, created_at, updated_at)
            SELECT id, event_id, 'screen-link', place, seed, token_hash, replaced_at, created_at, updated_at
            FROM screen_links
            SQL);
        $this->addSql('DROP TABLE screen_links');
        $this->addSql('CREATE UNIQUE INDEX uniq_event_link_token_hash ON event_links (token_hash)');
        $this->addSql('CREATE UNIQUE INDEX uniq_event_link_key ON event_links (event_id, purpose, link_key) WHERE (replaced_at IS NULL)');
        $this->addSql('CREATE INDEX IDX_9099103471F7E88B ON event_links (event_id)');
        $this->addSql('ALTER TABLE event_links ADD CONSTRAINT FK_9099103471F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE screen_links (
                id           UUID NOT NULL,
                event_id     UUID NOT NULL,
                place        VARCHAR(240) NOT NULL,
                seed         VARCHAR(64) NOT NULL,
                token_hash   VARCHAR(64) NOT NULL,
                replaced_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                created_at   TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at   TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql(<<<'SQL'
            INSERT INTO screen_links (id, event_id, place, seed, token_hash, replaced_at, created_at, updated_at)
            SELECT id, event_id, link_key, seed, token_hash, replaced_at, created_at, updated_at
            FROM event_links
            WHERE purpose = 'screen-link'
            SQL);
        $this->addSql('DROP TABLE event_links');
        $this->addSql('CREATE UNIQUE INDEX uniq_screen_link_token_hash ON screen_links (token_hash)');
        $this->addSql('CREATE UNIQUE INDEX uniq_screen_link_place ON screen_links (event_id, place) WHERE (replaced_at IS NULL)');
        $this->addSql('CREATE INDEX IDX_AC85815C71F7E88B ON screen_links (event_id)');
        $this->addSql('ALTER TABLE screen_links ADD CONSTRAINT FK_AC85815C71F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
    }
}
