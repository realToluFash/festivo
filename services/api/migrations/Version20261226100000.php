<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261226100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Marks an event once a guest data run has erased all its guests\' details, those erased by past runs included (sc-210687).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events ADD guest_details_erased_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
        $this->addSql('ALTER TABLE guest_erasures ADD whole_events BOOLEAN DEFAULT false NOT NULL');
        $this->addSql(<<<'SQL'
            UPDATE guest_erasures g
            SET    whole_events = true
            WHERE  g.asked_by_id IS NULL
              AND  EXISTS (
                       SELECT 1
                       FROM   audit_entries a
                       WHERE  a.action = 'guest_data.ran'
                         AND  a.subject_id = g.organisation_id
                         AND  a.occurred_at = g.asked_at
                         AND  a.changes::jsonb -> 'events' -> 1 @> g.event_ids
                   )
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE events e
            SET    guest_details_erased_at = ran.erased_at
            FROM   (
                       SELECT named.id, MIN(g.asked_at) AS erased_at
                       FROM   guest_erasures g
                       CROSS  JOIN LATERAL jsonb_array_elements_text(g.event_ids) AS named (id)
                       WHERE  g.whole_events
                         AND  g.finished_at IS NOT NULL
                       GROUP  BY named.id
                   ) ran
            WHERE  e.id = ran.id::uuid
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_erasures DROP whole_events');
        $this->addSql('ALTER TABLE events DROP guest_details_erased_at');
    }
}
