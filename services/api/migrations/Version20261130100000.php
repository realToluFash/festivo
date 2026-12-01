<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261130100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Change a plate: the request\'s guest and new dish, each change made, and the changes an order records (sc-105404).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_requests
                ADD plate_guest_id   UUID DEFAULT NULL,
                ADD plate_dish_id    UUID DEFAULT NULL,
                ADD plate_variant_id UUID DEFAULT NULL
            SQL);
        $this->addSql('CREATE INDEX IDX_4AF1E2E37DC9093 ON guest_requests (plate_guest_id)');
        $this->addSql('CREATE INDEX IDX_4AF1E2EE5303DA1 ON guest_requests (plate_dish_id)');
        $this->addSql('CREATE INDEX IDX_4AF1E2EDCDD9F25 ON guest_requests (plate_variant_id)');
        $this->addSql('ALTER TABLE guest_requests ADD CONSTRAINT FK_4AF1E2E37DC9093 FOREIGN KEY (plate_guest_id) REFERENCES guests (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_requests ADD CONSTRAINT FK_4AF1E2EE5303DA1 FOREIGN KEY (plate_dish_id) REFERENCES menu_dishes (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE guest_requests ADD CONSTRAINT FK_4AF1E2EDCDD9F25 FOREIGN KEY (plate_variant_id) REFERENCES menu_dish_variants (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE plate_changes (
                id         UUID NOT NULL,
                event_id   UUID NOT NULL,
                course_id  UUID NOT NULL,
                guest_id   UUID NOT NULL,
                dish_id    UUID NOT NULL,
                variant_id UUID DEFAULT NULL,
                made_at    TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                made_by_id UUID DEFAULT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_plate_change_guest ON plate_changes (guest_id, course_id)');
        $this->addSql('CREATE INDEX IDX_D19E355771F7E88B ON plate_changes (event_id)');
        $this->addSql('CREATE INDEX IDX_D19E3557591CC992 ON plate_changes (course_id)');
        $this->addSql('CREATE INDEX IDX_D19E35579A4AA658 ON plate_changes (guest_id)');
        $this->addSql('CREATE INDEX IDX_D19E3557148EB0CB ON plate_changes (dish_id)');
        $this->addSql('CREATE INDEX IDX_D19E35573B69A9AF ON plate_changes (variant_id)');
        $this->addSql('CREATE INDEX IDX_D19E355790B9D269 ON plate_changes (made_by_id)');
        $this->addSql('ALTER TABLE plate_changes ADD CONSTRAINT FK_D19E355771F7E88B FOREIGN KEY (event_id) REFERENCES events (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE plate_changes ADD CONSTRAINT FK_D19E3557591CC992 FOREIGN KEY (course_id) REFERENCES menu_courses (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE plate_changes ADD CONSTRAINT FK_D19E35579A4AA658 FOREIGN KEY (guest_id) REFERENCES guests (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE plate_changes ADD CONSTRAINT FK_D19E3557148EB0CB FOREIGN KEY (dish_id) REFERENCES menu_dishes (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE plate_changes ADD CONSTRAINT FK_D19E35573B69A9AF FOREIGN KEY (variant_id) REFERENCES menu_dish_variants (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE plate_changes ADD CONSTRAINT FK_D19E355790B9D269 FOREIGN KEY (made_by_id) REFERENCES users (id) ON DELETE SET NULL NOT DEFERRABLE');

        $this->addSql("ALTER TABLE service_plates ADD changes JSON DEFAULT '[]' NOT NULL");
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE service_plates DROP changes');
        $this->addSql('DROP TABLE plate_changes');
        $this->addSql('ALTER TABLE guest_requests DROP CONSTRAINT FK_4AF1E2E37DC9093');
        $this->addSql('ALTER TABLE guest_requests DROP CONSTRAINT FK_4AF1E2EE5303DA1');
        $this->addSql('ALTER TABLE guest_requests DROP CONSTRAINT FK_4AF1E2EDCDD9F25');
        $this->addSql(<<<'SQL'
            ALTER TABLE guest_requests
                DROP plate_guest_id,
                DROP plate_dish_id,
                DROP plate_variant_id
            SQL);
    }
}
