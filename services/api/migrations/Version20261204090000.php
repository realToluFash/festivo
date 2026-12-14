<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261204090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'The person speaking can be texted 10 minutes before each cue, at a number proved by a code (sc-14611).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE cue_text_numbers (
                id             UUID NOT NULL,
                link_id        UUID NOT NULL,
                number         VARCHAR(32) NOT NULL,
                country_code   VARCHAR(2) NOT NULL,
                locale         VARCHAR(8) NOT NULL,
                codes_by_text  BOOLEAN DEFAULT false NOT NULL,
                verified_at    TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                channel        VARCHAR(16) DEFAULT NULL,
                created_at     TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at     TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_cue_text_number_on ON cue_text_numbers (link_id) WHERE (verified_at IS NOT NULL)');
        $this->addSql('CREATE UNIQUE INDEX uniq_cue_text_number_pending ON cue_text_numbers (link_id) WHERE (verified_at IS NULL)');
        $this->addSql('CREATE INDEX IDX_C78736AEADA40271 ON cue_text_numbers (link_id)');
        $this->addSql('ALTER TABLE cue_text_numbers ADD CONSTRAINT FK_C78736AEADA40271 FOREIGN KEY (link_id) REFERENCES event_links (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE cue_text_codes (
                id                     UUID NOT NULL,
                link_id                UUID NOT NULL,
                number_id              UUID DEFAULT NULL,
                country                VARCHAR(2) NOT NULL,
                sent_at                TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                whatsapp_hold          UUID DEFAULT NULL,
                sms_hold               UUID DEFAULT NULL,
                whatsapp_message_id    VARCHAR(128) DEFAULT NULL,
                sms_sid                VARCHAR(64) DEFAULT NULL,
                sms_sent               BOOLEAN DEFAULT false NOT NULL,
                sms_parts              SMALLINT DEFAULT NULL,
                whatsapp_delivered_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                whatsapp_failed        BOOLEAN DEFAULT false NOT NULL,
                sms_delivered_at       TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                sms_failed             BOOLEAN DEFAULT false NOT NULL,
                charged_at             TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                credits_refused        BOOLEAN DEFAULT false NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_cue_text_code_link ON cue_text_codes (link_id, sent_at)');
        $this->addSql('CREATE INDEX idx_cue_text_code_whatsapp ON cue_text_codes (whatsapp_message_id)');
        $this->addSql('CREATE INDEX idx_cue_text_code_sms ON cue_text_codes (sms_sid)');
        $this->addSql('CREATE INDEX IDX_8DF83D3EADA40271 ON cue_text_codes (link_id)');
        $this->addSql('CREATE INDEX IDX_8DF83D3E30A1DE10 ON cue_text_codes (number_id)');
        $this->addSql('ALTER TABLE cue_text_codes ADD CONSTRAINT FK_8DF83D3EADA40271 FOREIGN KEY (link_id) REFERENCES event_links (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE cue_text_codes ADD CONSTRAINT FK_8DF83D3E30A1DE10 FOREIGN KEY (number_id) REFERENCES cue_text_numbers (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE cue_texts (
                id          UUID NOT NULL,
                number_id   UUID NOT NULL,
                item_id     UUID DEFAULT NULL,
                hold        UUID DEFAULT NULL,
                settled_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                sent        BOOLEAN DEFAULT false NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_cue_text_item ON cue_texts (number_id, item_id)');
        $this->addSql('CREATE INDEX IDX_9B160BF930A1DE10 ON cue_texts (number_id)');
        $this->addSql('CREATE INDEX IDX_9B160BF9126F525E ON cue_texts (item_id)');
        $this->addSql('ALTER TABLE cue_texts ADD CONSTRAINT FK_9B160BF930A1DE10 FOREIGN KEY (number_id) REFERENCES cue_text_numbers (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE cue_texts ADD CONSTRAINT FK_9B160BF9126F525E FOREIGN KEY (item_id) REFERENCES schedule_items (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql('ALTER TABLE verification_challenges ADD cue_text_number_id UUID DEFAULT NULL');
        $this->addSql('CREATE INDEX idx_verification_challenge_cue_text_number ON verification_challenges (cue_text_number_id)');
        $this->addSql('CREATE UNIQUE INDEX uniq_live_challenge_per_cue_text_number ON verification_challenges (cue_text_number_id) WHERE (revoked_at IS NULL)');
        $this->addSql('ALTER TABLE verification_challenges ADD CONSTRAINT FK_9C222DEE71501BAD FOREIGN KEY (cue_text_number_id) REFERENCES cue_text_numbers (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE verification_challenges DROP CONSTRAINT verification_challenge_one_subject');
        $this->addSql('ALTER TABLE verification_challenges ADD CONSTRAINT verification_challenge_one_subject CHECK (num_nonnulls(email_address_id, phone_number_id, phone_sign_in_id, cue_text_number_id) = 1)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DELETE FROM verification_challenges WHERE cue_text_number_id IS NOT NULL');
        $this->addSql('ALTER TABLE verification_challenges DROP CONSTRAINT verification_challenge_one_subject');
        $this->addSql('ALTER TABLE verification_challenges DROP COLUMN cue_text_number_id');
        $this->addSql('ALTER TABLE verification_challenges ADD CONSTRAINT verification_challenge_one_subject CHECK (num_nonnulls(email_address_id, phone_number_id, phone_sign_in_id) = 1)');
        $this->addSql('DROP TABLE cue_texts');
        $this->addSql('DROP TABLE cue_text_codes');
        $this->addSql('DROP TABLE cue_text_numbers');
    }
}
