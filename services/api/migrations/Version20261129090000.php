<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261129090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Start service, the course the room is on, each course\'s threshold and the floor lead\'s answers to the cues (sc-4009). An event with a course already fired reads as started from its first fire, with the room on the latest course fired since that course\'s first fire.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE service_runs (
                id            UUID NOT NULL,
                event_id      UUID NOT NULL,
                started_at    TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL,
                started_by_id UUID DEFAULT NULL,
                course_id     UUID DEFAULT NULL,
                course_since  TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL,
                ended_at      TIMESTAMP(3) WITHOUT TIME ZONE DEFAULT NULL,
                ended_by_id   UUID DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX UNIQ_4E79CFF371F7E88B ON service_runs (event_id)');
        $this->addSql('CREATE INDEX IDX_4E79CFF39740C9D5 ON service_runs (started_by_id)');
        $this->addSql('CREATE INDEX IDX_4E79CFF3591CC992 ON service_runs (course_id)');
        $this->addSql('CREATE INDEX IDX_4E79CFF3F24AC4EF ON service_runs (ended_by_id)');
        $this->addSql('ALTER TABLE service_runs ADD CONSTRAINT FK_4E79CFF371F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_runs ADD CONSTRAINT FK_4E79CFF39740C9D5 FOREIGN KEY (started_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_runs ADD CONSTRAINT FK_4E79CFF3591CC992 FOREIGN KEY (course_id) REFERENCES menu_courses (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_runs ADD CONSTRAINT FK_4E79CFF3F24AC4EF FOREIGN KEY (ended_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE service_cues (
                id                  UUID NOT NULL,
                event_id            UUID NOT NULL,
                course_id           UUID NOT NULL,
                held_until          TIMESTAMP(3) WITHOUT TIME ZONE DEFAULT NULL,
                prompt_dismissed_at TIMESTAMP(3) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX UNIQ_452826C2591CC992 ON service_cues (course_id)');
        $this->addSql('CREATE INDEX IDX_452826C271F7E88B ON service_cues (event_id)');
        $this->addSql('ALTER TABLE service_cues ADD CONSTRAINT FK_452826C271F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_cues ADD CONSTRAINT FK_452826C2591CC992 FOREIGN KEY (course_id) REFERENCES menu_courses (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql('ALTER TABLE menu_courses ADD suggest_at SMALLINT DEFAULT 80 NOT NULL');

        $this->addSql(<<<'SQL'
            INSERT INTO service_runs (id, event_id, started_at, started_by_id, course_id, course_since)
            SELECT gen_random_uuid(), first.event_id, first.started_at, first.fired_by_id, latest.course_id, latest.since
              FROM (
                    SELECT DISTINCT ON (event_id) event_id, fired_at AS started_at, fired_by_id
                      FROM service_firings
                     ORDER BY event_id, fired_at
                   ) first
              JOIN (
                    SELECT DISTINCT ON (event_id) event_id, course_id, since
                      FROM (
                            SELECT event_id, course_id, MIN(fired_at) AS since, MAX(fired_at) AS last
                              FROM service_firings
                             GROUP BY event_id, course_id
                           ) per_course
                     ORDER BY event_id, last DESC
                   ) latest ON latest.event_id = first.event_id
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE menu_courses DROP COLUMN suggest_at');
        $this->addSql('DROP TABLE service_cues');
        $this->addSql('DROP TABLE service_runs');
    }
}
