<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261208230100 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Each call to an assistant tool, recorded with the person, the conversation and the call id it was traced to (sc-79).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE assistant_tool_calls (
                id                   UUID NOT NULL,
                occurred_at          TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                actor_type           VARCHAR(20) NOT NULL,
                actor_id             UUID DEFAULT NULL,
                session_id           VARCHAR(64) NOT NULL,
                call_id              VARCHAR(128) NOT NULL,
                organisation_id      UUID NOT NULL,
                event_id             UUID DEFAULT NULL,
                tool                 VARCHAR(80) NOT NULL,
                arguments            JSON DEFAULT NULL,
                outcome              VARCHAR(20) NOT NULL,
                arguments_erased_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_assistant_tool_call_occurred ON assistant_tool_calls (occurred_at)');
        $this->addSql('CREATE INDEX idx_assistant_tool_call_actor ON assistant_tool_calls (actor_type, actor_id)');
        $this->addSql('CREATE INDEX idx_assistant_tool_call_session ON assistant_tool_calls (session_id, call_id)');
        $this->addSql('CREATE INDEX idx_assistant_tool_call_organisation ON assistant_tool_calls (organisation_id)');
        $this->addSql('CREATE INDEX idx_assistant_tool_call_event ON assistant_tool_calls (event_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE assistant_tool_calls');
    }
}
