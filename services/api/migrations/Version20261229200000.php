<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261229200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'The room proposed from a floor plan (sc-3996): its own kind of use, 40 credits in the unit costs in force and in any announced, and each uploaded floor plan until its file is erased.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE usage_reservations DROP CONSTRAINT chk_usage_reservation_kind');
        $this->addSql("ALTER TABLE usage_reservations ADD CONSTRAINT chk_usage_reservation_kind CHECK (kind IN ('email', 'sms', 'whatsapp', 'ai_request', 'floor_plan'))");
        $this->addSql('ALTER TABLE usage_records DROP CONSTRAINT chk_usage_record_key_scope');
        $this->addSql(<<<'SQL'
            ALTER TABLE usage_records ADD CONSTRAINT chk_usage_record_key_scope CHECK (
                (kind IN ('email', 'sms', 'whatsapp') AND key_scope = 'message')
                OR (kind IN ('ai_request', 'floor_plan', 'storage_bytes') AND key_scope = kind)
            )
            SQL);

        // A version announced and not yet in force gets the price too, or a floor plan would have none from its day. Published a second after the one it copies, so the two never tie.
        $this->addSql(<<<'SQL'
            INSERT INTO catalogue_versions (id, part, name, terms, note, published_by, published_at, effective_from)
            SELECT DISTINCT ON (effective_from)
                   gen_random_uuid(),
                   'unit_costs',
                   LEFT(name, 27) || ', floor plans',
                   jsonb_set(terms, '{ai,floor_plan}', '40'),
                   'A room proposed from a floor plan costs 40 credits (sc-3996). Every other unit cost is as in ' || name || '.',
                   'sc-3996',
                   GREATEST(NOW(), published_at + INTERVAL '1 second'),
                   effective_from
            FROM catalogue_versions
            WHERE part = 'unit_costs'
              AND effective_from >= (SELECT MAX(effective_from) FROM catalogue_versions WHERE part = 'unit_costs' AND effective_from <= NOW())
            ORDER BY effective_from, published_at DESC
            SQL);

        $this->addSql(<<<'SQL'
            CREATE TABLE floor_plan_uploads (
                id               UUID NOT NULL,
                organisation_id  UUID NOT NULL,
                event_id         UUID NOT NULL,
                user_id          UUID NOT NULL,
                object_key       VARCHAR(255) NOT NULL,
                content_type     VARCHAR(40) NOT NULL,
                uploaded_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                erase_from       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_floor_plan_upload_erase ON floor_plan_uploads (erase_from)');
        $this->addSql('CREATE INDEX idx_floor_plan_upload_event ON floor_plan_uploads (event_id)');
        $this->addSql('CREATE INDEX idx_floor_plan_upload_organisation ON floor_plan_uploads (organisation_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE floor_plan_uploads');
        $this->addSql("DELETE FROM catalogue_versions WHERE part = 'unit_costs' AND published_by = 'sc-3996'");
        $this->addSql('ALTER TABLE usage_records DROP CONSTRAINT chk_usage_record_key_scope');
        $this->addSql(<<<'SQL'
            ALTER TABLE usage_records ADD CONSTRAINT chk_usage_record_key_scope CHECK (
                (kind IN ('email', 'sms', 'whatsapp') AND key_scope = 'message')
                OR (kind IN ('ai_request', 'storage_bytes') AND key_scope = kind)
            )
            SQL);
        $this->addSql('ALTER TABLE usage_reservations DROP CONSTRAINT chk_usage_reservation_kind');
        $this->addSql("ALTER TABLE usage_reservations ADD CONSTRAINT chk_usage_reservation_kind CHECK (kind IN ('email', 'sms', 'whatsapp', 'ai_request'))");
    }
}
