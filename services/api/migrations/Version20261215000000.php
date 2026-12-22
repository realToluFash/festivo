<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261215000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Records inbound guest replies, sender matches, conversation triage, event reply addresses and the refusal reason for an unavailable WhatsApp notice (sc-3976).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE inbound_messages (
                id                  UUID NOT NULL,
                event_id            UUID NOT NULL,
                guest_id            UUID DEFAULT NULL,
                channel             VARCHAR(10) NOT NULL,
                kind                VARCHAR(10) NOT NULL,
                sender              VARCHAR(320) NOT NULL,
                body                TEXT NOT NULL,
                attachments_dropped INT DEFAULT 0 NOT NULL,
                shared_by           INT DEFAULT 0 NOT NULL,
                provider_id         VARCHAR(255) DEFAULT NULL,
                received_at         TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_inbound_message_event ON inbound_messages (event_id, received_at)');
        $this->addSql('CREATE INDEX idx_inbound_message_guest ON inbound_messages (guest_id, received_at)');
        $this->addSql('CREATE UNIQUE INDEX uniq_inbound_message_provider ON inbound_messages (provider_id)');
        $this->addSql('CREATE INDEX IDX_967071FD71F7E88B ON inbound_messages (event_id)');
        $this->addSql('CREATE INDEX IDX_967071FD9A4AA658 ON inbound_messages (guest_id)');
        $this->addSql('ALTER TABLE inbound_messages ADD CONSTRAINT FK_967071FD71F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE inbound_messages ADD CONSTRAINT FK_967071FD9A4AA658 FOREIGN KEY (guest_id) REFERENCES guests (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE conversation_senders (
                id              UUID NOT NULL,
                event_id        UUID NOT NULL,
                sender          VARCHAR(320) NOT NULL,
                guest_id        UUID NOT NULL,
                matched_by_id   UUID DEFAULT NULL,
                matched_by_name VARCHAR(255) NOT NULL,
                matched_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_conversation_sender ON conversation_senders (event_id, sender)');
        $this->addSql('CREATE INDEX IDX_8BDC1E6A71F7E88B ON conversation_senders (event_id)');
        $this->addSql('CREATE INDEX IDX_8BDC1E6A9A4AA658 ON conversation_senders (guest_id)');
        $this->addSql('CREATE INDEX IDX_8BDC1E6A1023CA69 ON conversation_senders (matched_by_id)');
        $this->addSql('ALTER TABLE conversation_senders ADD CONSTRAINT FK_8BDC1E6A71F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE conversation_senders ADD CONSTRAINT FK_8BDC1E6A9A4AA658 FOREIGN KEY (guest_id) REFERENCES guests (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE conversation_senders ADD CONSTRAINT FK_8BDC1E6A1023CA69 FOREIGN KEY (matched_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE conversation_dones (
                id           UUID NOT NULL,
                event_id     UUID NOT NULL,
                conversation VARCHAR(340) NOT NULL,
                done_by_id   UUID DEFAULT NULL,
                done_by_name VARCHAR(255) NOT NULL,
                done_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_conversation_done ON conversation_dones (event_id, conversation)');
        $this->addSql('CREATE INDEX IDX_4ECCBBA771F7E88B ON conversation_dones (event_id)');
        $this->addSql('CREATE INDEX IDX_4ECCBBA735AE3EF9 ON conversation_dones (done_by_id)');
        $this->addSql('ALTER TABLE conversation_dones ADD CONSTRAINT FK_4ECCBBA771F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE conversation_dones ADD CONSTRAINT FK_4ECCBBA735AE3EF9 FOREIGN KEY (done_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE event_reply_addresses (
                event_id  UUID        NOT NULL,
                token     VARCHAR(32) NOT NULL,
                PRIMARY KEY (event_id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_event_reply_address_token ON event_reply_addresses (token)');
        $this->addSql('ALTER TABLE event_reply_addresses ADD CONSTRAINT FK_6BBB60A871F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE notification_deliveries ALTER COLUMN not_sent_reason TYPE VARCHAR(32)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE notification_deliveries ALTER COLUMN not_sent_reason TYPE VARCHAR(20)');
        $this->addSql('DROP TABLE event_reply_addresses');
        $this->addSql('DROP TABLE conversation_dones');
        $this->addSql('DROP TABLE conversation_senders');
        $this->addSql('DROP TABLE inbound_messages');
    }
}
