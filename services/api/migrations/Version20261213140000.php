<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261213140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Keeps on each event the enquiry it was made from, as a bare id that outlives the enquiry, so a restore can link it again (sc-161250). An event made before it takes the id from its Won enquiry, or from the audit trail once deleted.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE events ADD made_from_enquiry_id UUID DEFAULT NULL');
        $this->addSql('CREATE INDEX idx_event_made_from_enquiry ON events (made_from_enquiry_id)');
        $this->addSql(<<<'SQL'
            UPDATE events e
               SET made_from_enquiry_id = a.enquiry_id
              FROM (SELECT DISTINCT ON (subject_id)
                           subject_id,
                           (changes -> 'enquiry' ->> 1)::uuid AS enquiry_id
                      FROM audit_entries
                     WHERE action = 'event.made_from_enquiry'
                       AND subject_type = 'Event'
                     ORDER BY subject_id, occurred_at DESC) a
             WHERE a.subject_id = e.id
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE events e
               SET made_from_enquiry_id = q.id
              FROM enquiries q
             WHERE q.event_id = e.id
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX idx_event_made_from_enquiry');
        $this->addSql('ALTER TABLE events DROP made_from_enquiry_id');
    }
}
