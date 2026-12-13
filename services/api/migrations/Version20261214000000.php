<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261214000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Warn 48 hours before an automatic send the credits cannot cover (sc-163882): each send warned about, once, and who made each event live.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE credits_warnings (
                id               UUID NOT NULL,
                organisation_id  UUID NOT NULL,
                event_id         UUID NOT NULL,
                message          VARCHAR(20) NOT NULL,
                sends            JSONB NOT NULL,
                sends_at         TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                credits          INT NOT NULL,
                raised_at        TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                cleared_at       TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_credits_warning_send ON credits_warnings (event_id, message, sends_at) WHERE cleared_at IS NULL');
        $this->addSql('CREATE INDEX idx_credits_warning_organisation ON credits_warnings (organisation_id)');
        $this->addSql('CREATE INDEX idx_credits_warning_event ON credits_warnings (event_id)');
        $this->addSql('CREATE INDEX idx_credits_warning_open ON credits_warnings (organisation_id) WHERE cleared_at IS NULL');
        $this->addSql('ALTER TABLE credits_warnings ADD CONSTRAINT fk_credits_warning_organisation FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE credits_warnings ADD CONSTRAINT fk_credits_warning_event FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql("ALTER TABLE credits_warnings ADD CONSTRAINT credits_warning_message CHECK (message IN ('reminders', 'beforeYouCome'))");

        $this->addSql('ALTER TABLE events ADD made_live_by_id UUID DEFAULT NULL');
        $this->addSql('ALTER TABLE events ADD CONSTRAINT fk_event_made_live_by FOREIGN KEY (made_live_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('CREATE INDEX idx_event_made_live_by ON events (made_live_by_id)');
        $this->addSql(<<<'SQL'
            UPDATE events e
            SET    made_live_by_id = a.actor_id
            FROM   (
                SELECT DISTINCT ON (subject_id) subject_id, actor_id
                FROM   audit_entries
                WHERE  subject_type = 'Event' AND action = 'event.made_live' AND actor_type = 'user'
                ORDER  BY subject_id, occurred_at DESC
            ) a
            WHERE  a.subject_id = e.id
              AND  EXISTS (SELECT 1 FROM users u WHERE u.id = a.actor_id)
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events DROP made_live_by_id');
        $this->addSql('DROP TABLE credits_warnings');
    }
}
