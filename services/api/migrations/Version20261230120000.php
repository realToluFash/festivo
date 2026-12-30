<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261230120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A sent guest message keeps the days its event had when it went (sc-220073).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages ADD event_days JSONB DEFAULT NULL');
        $this->addSql(<<<'SQL'
            UPDATE guest_messages m
            SET    event_days = jsonb_build_object(
                       'firstDay', to_char(e.starts_at, 'YYYY-MM-DD'),
                       'lastDay', to_char(e.ends_at, 'YYYY-MM-DD'),
                       'timeZone', e.time_zone
                   )
            FROM   events e
            WHERE  e.id = m.event_id
              AND  m.went_at IS NOT NULL
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE guest_messages DROP event_days');
    }
}
