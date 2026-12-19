<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261208210000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Enquiries and their notes (sc-31226), and a plans version whose Enterprise features add enquiries, every subscription on the version it copies moved onto it. No enquiry predates this.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE enquiries (
                id                  UUID NOT NULL,
                organisation_id     UUID NOT NULL,
                client_name         VARCHAR(400) NOT NULL,
                phone               VARCHAR(20) DEFAULT NULL,
                phone_country_code  VARCHAR(2) DEFAULT NULL,
                email               VARCHAR(254) DEFAULT NULL,
                best_way            VARCHAR(16) DEFAULT NULL,
                event_type          VARCHAR(20) DEFAULT NULL,
                date                DATE DEFAULT NULL,
                guests              INT DEFAULT NULL,
                place               VARCHAR(800) DEFAULT NULL,
                budget_minor        BIGINT DEFAULT NULL,
                budget_currency     VARCHAR(3) DEFAULT NULL,
                found_via           VARCHAR(16) DEFAULT NULL,
                assigned_to_id      UUID DEFAULT NULL,
                status              VARCHAR(8) NOT NULL,
                lost_reason         VARCHAR(24) DEFAULT NULL,
                lost_line           VARCHAR(800) DEFAULT NULL,
                created_by_id       UUID DEFAULT NULL,
                created_at          TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                changed_at          TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_enquiry_organisation_status ON enquiries (organisation_id, status)');
        $this->addSql('CREATE INDEX idx_enquiry_assigned_to ON enquiries (assigned_to_id)');
        $this->addSql('CREATE INDEX IDX_E7F817C19E6B1585 ON enquiries (organisation_id)');
        $this->addSql('CREATE INDEX IDX_E7F817C1B03A8386 ON enquiries (created_by_id)');
        $this->addSql('ALTER TABLE enquiries ADD CONSTRAINT FK_E7F817C19E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE enquiries ADD CONSTRAINT FK_E7F817C1F4BD7827 FOREIGN KEY (assigned_to_id) REFERENCES memberships (id) ON DELETE SET NULL NOT DEFERRABLE');
        $this->addSql('ALTER TABLE enquiries ADD CONSTRAINT FK_E7F817C1B03A8386 FOREIGN KEY (created_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE enquiry_notes (
                id          UUID NOT NULL,
                enquiry_id  UUID NOT NULL,
                author_id   UUID DEFAULT NULL,
                text        TEXT NOT NULL,
                written_at  TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                edited_at   TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_enquiry_note_enquiry ON enquiry_notes (enquiry_id)');
        $this->addSql('CREATE INDEX IDX_AFA38C6FF675F31B ON enquiry_notes (author_id)');
        $this->addSql('ALTER TABLE enquiry_notes ADD CONSTRAINT FK_AFA38C6FBD918DFF FOREIGN KEY (enquiry_id) REFERENCES enquiries (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE enquiry_notes ADD CONSTRAINT FK_AFA38C6FF675F31B FOREIGN KEY (author_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        // sc-581's one Enterprise feature list gains enquiries. A version is never edited (sc-3928), so this publishes the one in force with it added, and moves whoever is on that one across: an Enterprise organisation has Enquiries from today, a Free one still does not.
        $this->addSql(<<<'SQL'
            INSERT INTO catalogue_versions (id, part, name, terms, note, published_by, published_at, effective_from)
            SELECT gen_random_uuid(),
                   'plans',
                   '2026-12-08 enquiries',
                   jsonb_set(terms, '{enterprise,features}', (terms -> 'enterprise' -> 'features') || '["enquiries"]'::jsonb),
                   'Enterprise unlocks Enquiries (sc-31226). Everything else is as in ' || name || '.',
                   'sc-31226',
                   GREATEST(NOW(), published_at + INTERVAL '1 second'),
                   GREATEST(NOW(), effective_from + INTERVAL '1 second')
            FROM   catalogue_versions
            WHERE  part = 'plans'
            ORDER  BY effective_from DESC, published_at DESC, name DESC
            LIMIT  1
            SQL);
        $this->addSql(<<<'SQL'
            UPDATE subscriptions
            SET    catalogue_version_id = (SELECT id FROM catalogue_versions WHERE part = 'plans' AND name = '2026-12-08 enquiries')
            WHERE  catalogue_version_id = (
                       SELECT id
                       FROM   catalogue_versions
                       WHERE  part = 'plans' AND name <> '2026-12-08 enquiries'
                       ORDER  BY effective_from DESC, published_at DESC, name DESC
                       LIMIT  1
                   )
            SQL);
    }

    public function down(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            UPDATE subscriptions
            SET    catalogue_version_id = (
                       SELECT id
                       FROM   catalogue_versions
                       WHERE  part = 'plans' AND name <> '2026-12-08 enquiries'
                       ORDER  BY effective_from DESC, published_at DESC, name DESC
                       LIMIT  1
                   )
            WHERE  catalogue_version_id = (SELECT id FROM catalogue_versions WHERE part = 'plans' AND name = '2026-12-08 enquiries')
            SQL);
        $this->addSql("DELETE FROM catalogue_versions WHERE part = 'plans' AND name = '2026-12-08 enquiries'");
        $this->addSql('DROP TABLE enquiry_notes');
        $this->addSql('DROP TABLE enquiries');
    }
}
