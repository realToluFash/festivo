<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261210200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Consultations (sc-31228): a start saved as the wall-clock time of its zone becomes UTC, as it is read back, and each enquiry\'s last consultation follows; an erased or deleted enquiry\'s consultations lose the place and link the client was told.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE consultations
               SET starts_at        = (starts_at AT TIME ZONE time_zone) AT TIME ZONE 'UTC',
                   booked_starts_at = (booked_starts_at AT TIME ZONE booked_time_zone) AT TIME ZONE 'UTC'
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE enquiries e
               SET last_consultation_at = (
                       SELECT MAX(c.starts_at)
                         FROM consultations c
                        WHERE c.enquiry_id = e.id
                          AND c.cancelled_at IS NULL
                   )
             WHERE e.last_consultation_at IS NOT NULL
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE consultations
               SET booked_place = NULL,
                   booked_link  = NULL
             WHERE enquiry_id IS NULL
                OR enquiry_id IN (SELECT id FROM enquiries WHERE erased_at IS NOT NULL)
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE consultations
               SET starts_at        = (starts_at AT TIME ZONE 'UTC') AT TIME ZONE time_zone,
                   booked_starts_at = (booked_starts_at AT TIME ZONE 'UTC') AT TIME ZONE booked_time_zone
            SQL);
    }
}
