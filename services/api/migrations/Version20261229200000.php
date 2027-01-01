<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261229200000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Each floor plan uploaded for the assistant (sc-3996), until its file is erased.';
    }

    public function up(Schema $schema): void
    {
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
    }
}
