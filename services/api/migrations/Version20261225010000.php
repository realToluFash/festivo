<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225010000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Links a WhatsApp ID to the cue link number Meta\'s receipts verified, and remembers the numberless STOPs already acted on (sc-206843).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE cue_text_whatsapp_ids (
                number_id         UUID NOT NULL,
                portfolio         VARCHAR(80) NOT NULL,
                user_id           VARCHAR(140) DEFAULT NULL,
                verified_sent_at  TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (number_id, portfolio)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_cue_text_whatsapp_id ON cue_text_whatsapp_ids (portfolio, user_id)');
        $this->addSql('ALTER TABLE cue_text_whatsapp_ids ADD CONSTRAINT fk_cue_text_whatsapp_id_number FOREIGN KEY (number_id) REFERENCES cue_text_numbers (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE whatsapp_handled_stops (
                message_hash  VARCHAR(64) NOT NULL,
                handled_at    TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (message_hash)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_whatsapp_handled_stop_at ON whatsapp_handled_stops (handled_at)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE whatsapp_handled_stops');
        $this->addSql('DROP TABLE cue_text_whatsapp_ids');
    }
}
