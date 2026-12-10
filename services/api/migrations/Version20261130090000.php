<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261130090000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'A guest\'s agreement to an organisation\'s WhatsApp, by the number\'s keyed hash, with the words they agreed to or the host who recorded it (sc-3950).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE guest_whatsapp_consents (
                id               UUID NOT NULL,
                organisation_id  UUID NOT NULL,
                number_hash      VARCHAR(64) NOT NULL,
                guest_id         UUID DEFAULT NULL,
                source           VARCHAR(16) NOT NULL,
                how              VARCHAR(16) DEFAULT NULL,
                recorded_by_id   UUID DEFAULT NULL,
                recorded_by_name VARCHAR(255) DEFAULT NULL,
                label            TEXT DEFAULT NULL,
                line             TEXT DEFAULT NULL,
                language         VARCHAR(8) DEFAULT NULL,
                recorded_at      TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX IDX_GUEST_WHATSAPP_CONSENTS_NUMBER ON guest_whatsapp_consents (organisation_id, number_hash, recorded_at)');
        $this->addSql('CREATE INDEX IDX_AACC01B79A4AA658 ON guest_whatsapp_consents (guest_id)');
        $this->addSql('CREATE INDEX IDX_AACC01B7D05A957B ON guest_whatsapp_consents (recorded_by_id)');
        $this->addSql('ALTER TABLE guest_whatsapp_consents ADD CONSTRAINT FK_AACC01B79E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_whatsapp_consents ADD CONSTRAINT FK_AACC01B79A4AA658 FOREIGN KEY (guest_id) REFERENCES guests (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_whatsapp_consents ADD CONSTRAINT FK_AACC01B7D05A957B FOREIGN KEY (recorded_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE guest_whatsapp_consents');
    }
}
