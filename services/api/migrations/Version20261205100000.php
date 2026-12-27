<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261205100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'What was said to the model is kept for 30 days, then only the counts remain; each turn names its organisation and event (sc-127459).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions
                ADD organisation_id  UUID DEFAULT NULL,
                ADD event_id         UUID DEFAULT NULL,
                ADD text_erased_at   TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ALTER system_prompt  DROP NOT NULL
            SQL);
        $this->addSql('CREATE INDEX idx_assistant_organisation ON assistant_interactions (organisation_id)');
        $this->addSql('CREATE INDEX idx_assistant_event ON assistant_interactions (event_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE assistant_interactions
            SET    system_prompt = ''
            WHERE  system_prompt IS NULL
            SQL);
        $this->addSql('DROP INDEX idx_assistant_event');
        $this->addSql('DROP INDEX idx_assistant_organisation');
        $this->addSql(<<<'SQL'
            ALTER TABLE assistant_interactions
                DROP organisation_id,
                DROP event_id,
                DROP text_erased_at,
                ALTER system_prompt  SET NOT NULL
            SQL);
    }
}
