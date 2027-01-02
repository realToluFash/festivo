<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261209200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Consultations booked on an enquiry, kept in the feed as cancelled for a while after it is deleted, and the latest one keeping it from erasure (sc-31228). None predates this.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE consultations (
                id               UUID NOT NULL,
                organisation_id  UUID NOT NULL,
                enquiry_id       UUID DEFAULT NULL,
                starts_at        TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                time_zone        VARCHAR(64) NOT NULL,
                minutes          INT NOT NULL,
                how              VARCHAR(16) NOT NULL,
                place            VARCHAR(800) DEFAULT NULL,
                link             VARCHAR(2048) DEFAULT NULL,
                led_by_id        UUID DEFAULT NULL,
                booked_by_id     UUID DEFAULT NULL,
                created_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                changed_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                cancelled_at     TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                sequence         INT NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_consultation_enquiry_starts ON consultations (enquiry_id, starts_at)');
        $this->addSql('CREATE INDEX idx_consultation_led_by ON consultations (led_by_id)');
        $this->addSql('CREATE INDEX IDX_242D8F539E6B1585 ON consultations (organisation_id)');
        $this->addSql('CREATE INDEX IDX_242D8F53BD918DFF ON consultations (enquiry_id)');
        $this->addSql('CREATE INDEX IDX_242D8F53F4A5BD90 ON consultations (booked_by_id)');
        $this->addSql('ALTER TABLE consultations ADD CONSTRAINT FK_242D8F539E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE consultations ADD CONSTRAINT FK_242D8F53BD918DFF FOREIGN KEY (enquiry_id) REFERENCES enquiries (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE consultations ADD CONSTRAINT FK_242D8F532AB1CD0C FOREIGN KEY (led_by_id) REFERENCES memberships (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE consultations ADD CONSTRAINT FK_242D8F53F4A5BD90 FOREIGN KEY (booked_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE enquiries ADD last_consultation_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE enquiries DROP last_consultation_at');
        $this->addSql('DROP TABLE consultations');
    }
}
