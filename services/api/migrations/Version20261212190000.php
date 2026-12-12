<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261212190000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return "Keeps Meta's WhatsApp rate cards as dated data, never edited, which price a message to a market the unit costs do not list (sc-149052).";
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE whatsapp_rate_cards (
                id            UUID NOT NULL,
                effective_on  DATE NOT NULL,
                applies_from  TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                markets       JSONB NOT NULL,
                note          TEXT NOT NULL,
                loaded_by     TEXT NOT NULL,
                loaded_at     TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_whatsapp_rate_card_effective_on ON whatsapp_rate_cards (effective_on)');
        $this->addSql('CREATE INDEX idx_whatsapp_rate_card_applies_from ON whatsapp_rate_cards (applies_from)');
        $this->addSql(<<<'SQL'
            CREATE FUNCTION whatsapp_rate_card_unchanged() RETURNS trigger AS $$
            BEGIN
                RAISE EXCEPTION 'A WhatsApp rate card is never edited: load a new one (sc-149052).';
            END $$ LANGUAGE plpgsql
            SQL);
        $this->addSql(<<<'SQL'
            CREATE TRIGGER whatsapp_rate_card_unchanged
            BEFORE UPDATE ON whatsapp_rate_cards
            FOR EACH ROW EXECUTE FUNCTION whatsapp_rate_card_unchanged()
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE whatsapp_rate_cards');
        $this->addSql('DROP FUNCTION whatsapp_rate_card_unchanged()');
    }
}
