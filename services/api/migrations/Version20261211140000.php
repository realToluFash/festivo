<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261211140000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Guests asked at their tables what they have in place of an item run out, and whether a replacement is the guest\'s own answer (sc-59426).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE service_asks (
                id           UUID NOT NULL,
                event_id     UUID NOT NULL,
                course_id    UUID NOT NULL,
                guest_id     UUID NOT NULL,
                item_key     VARCHAR(240) NOT NULL,
                run_out_at   TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL,
                asked_at     TIMESTAMP(3) WITHOUT TIME ZONE NOT NULL,
                asked_by_id  UUID DEFAULT NULL,
                ended_at     TIMESTAMP(3) WITHOUT TIME ZONE DEFAULT NULL,
                ended        VARCHAR(16) DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_service_ask_event ON service_asks (event_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_service_ask ON service_asks (course_id, guest_id, item_key, run_out_at)');
        $this->addSql('CREATE INDEX IDX_752FBF75591CC992 ON service_asks (course_id)');
        $this->addSql('CREATE INDEX IDX_752FBF759A4AA658 ON service_asks (guest_id)');
        $this->addSql('CREATE INDEX IDX_752FBF754F7A72E4 ON service_asks (asked_by_id)');
        $this->addSql('ALTER TABLE service_asks ADD CONSTRAINT FK_752FBF7571F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_asks ADD CONSTRAINT FK_752FBF75591CC992 FOREIGN KEY (course_id) REFERENCES menu_courses (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_asks ADD CONSTRAINT FK_752FBF759A4AA658 FOREIGN KEY (guest_id) REFERENCES guests (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_asks ADD CONSTRAINT FK_752FBF754F7A72E4 FOREIGN KEY (asked_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE service_replacements ADD by_guest BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE service_replacements DROP by_guest');
        $this->addSql('DROP TABLE service_asks');
    }
}
