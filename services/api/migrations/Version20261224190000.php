<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261224190000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Links a WhatsApp ID to the guest number Meta\'s receipts verified, and keeps the STOPs no number is known for yet (sc-206510).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE whatsapp_identities (
                portfolio         VARCHAR(80) NOT NULL,
                user_id           VARCHAR(140) NOT NULL,
                number            VARCHAR(32) NOT NULL,
                verified_sent_at  TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (portfolio, user_id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_whatsapp_identity_number ON whatsapp_identities (number, portfolio)');

        $this->addSql(<<<'SQL'
            CREATE TABLE whatsapp_identity_changes (
                id             UUID NOT NULL,
                portfolio      VARCHAR(80) NOT NULL,
                previous_hash  VARCHAR(64) DEFAULT NULL,
                current_hash   VARCHAR(64) DEFAULT NULL,
                number         VARCHAR(32) DEFAULT NULL,
                changed_at     TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                provider_id    VARCHAR(255) DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_whatsapp_identity_change_provider ON whatsapp_identity_changes (provider_id)');
        $this->addSql('CREATE INDEX idx_whatsapp_identity_change_previous ON whatsapp_identity_changes (portfolio, previous_hash)');
        $this->addSql('CREATE INDEX idx_whatsapp_identity_change_current ON whatsapp_identity_changes (portfolio, current_hash)');
        $this->addSql('CREATE INDEX idx_whatsapp_identity_change_number ON whatsapp_identity_changes (number, portfolio)');

        $this->addSql(<<<'SQL'
            CREATE TABLE whatsapp_pending_stops (
                portfolio     VARCHAR(80) NOT NULL,
                user_id_hash  VARCHAR(64) NOT NULL,
                stopped_at    TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                answered_at   TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (portfolio, user_id_hash)
            )
            SQL);

        $this->addSql('CREATE INDEX idx_guest_mobile ON guests (mobile)');
        $this->addSql(<<<'SQL'
            CREATE FUNCTION whatsapp_identity_number_gone() RETURNS trigger AS $$
            BEGIN
                -- Two transactions each removing one of a number's last two guests would otherwise both see the other's.
                -- They wait on one of 256 locks, not one per number: a purge of many guests would fill Postgres's lock table.
                PERFORM pg_advisory_xact_lock(hashtextextended('whatsapp-number-gone:' || (hashtext(OLD.mobile) & 255), 0));
                IF NOT EXISTS (SELECT 1 FROM guests WHERE mobile = OLD.mobile) THEN
                    DELETE FROM whatsapp_identities WHERE number = OLD.mobile;
                    UPDATE whatsapp_identity_changes SET number = NULL WHERE number = OLD.mobile;
                END IF;
                RETURN NULL;
            END $$ LANGUAGE plpgsql
            SQL);
        $this->addSql(<<<'SQL'
            CREATE TRIGGER whatsapp_identity_guest_deleted
            AFTER DELETE ON guests
            FOR EACH ROW WHEN (OLD.mobile IS NOT NULL)
            EXECUTE FUNCTION whatsapp_identity_number_gone()
            SQL);
        $this->addSql(<<<'SQL'
            CREATE TRIGGER whatsapp_identity_mobile_changed
            AFTER UPDATE OF mobile ON guests
            FOR EACH ROW WHEN (OLD.mobile IS NOT NULL AND OLD.mobile IS DISTINCT FROM NEW.mobile)
            EXECUTE FUNCTION whatsapp_identity_number_gone()
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TRIGGER whatsapp_identity_mobile_changed ON guests');
        $this->addSql('DROP TRIGGER whatsapp_identity_guest_deleted ON guests');
        $this->addSql('DROP FUNCTION whatsapp_identity_number_gone()');
        $this->addSql('DROP INDEX idx_guest_mobile');
        $this->addSql('DROP TABLE whatsapp_pending_stops');
        $this->addSql('DROP TABLE whatsapp_identity_changes');
        $this->addSql('DROP TABLE whatsapp_identities');
    }
}
