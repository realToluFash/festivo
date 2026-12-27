<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261225120100 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Holds an accepted request to delete an account, and the Apple authorisation it revokes (sc-206806).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE users ADD deletion_accepted_at TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL');

        $this->addSql(<<<'SQL'
            CREATE TABLE account_deletions (
                id                UUID NOT NULL,
                user_id           UUID NOT NULL,
                accepted_at       TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                proof_hash        VARCHAR(64) DEFAULT NULL,
                apple             VARCHAR(12) NOT NULL,
                apple_client_id   VARCHAR(255) DEFAULT NULL,
                apple_token       TEXT DEFAULT NULL,
                apple_tried_at    TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                created_at        TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at        TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_account_deletion_user ON account_deletions (user_id)');
        $this->addSql('ALTER TABLE account_deletions ADD CONSTRAINT fk_account_deletion_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE apple_authorisations (
                id          UUID NOT NULL,
                user_id     UUID NOT NULL,
                client_id   VARCHAR(255) NOT NULL,
                token       TEXT NOT NULL,
                expires_at  TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                created_at  TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at  TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_apple_authorisation_user ON apple_authorisations (user_id)');
        $this->addSql('CREATE INDEX idx_apple_authorisation_expires ON apple_authorisations (expires_at)');
        $this->addSql('ALTER TABLE apple_authorisations ADD CONSTRAINT fk_apple_authorisation_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql('ALTER TABLE phone_sign_ins ADD for_deletion BOOLEAN DEFAULT false NOT NULL');
        $this->addSql('ALTER TABLE phone_sign_ins DROP CONSTRAINT phone_sign_in_one_way_in');
        $this->addSql('ALTER TABLE phone_sign_ins ADD CONSTRAINT phone_sign_in_one_way_in CHECK (num_nonnulls(staff_member_id, door_code_id) = CASE WHEN for_deletion THEN 0 ELSE 1 END)');
        $this->addSql('ALTER TABLE organisation_sso_attempts ADD for_deletion BOOLEAN DEFAULT false NOT NULL');
        $this->addSql('ALTER TABLE billing_accounts ADD contact_owed BOOLEAN DEFAULT false NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE billing_accounts DROP contact_owed');
        $this->addSql('ALTER TABLE organisation_sso_attempts DROP for_deletion');
        $this->addSql('DELETE FROM phone_sign_ins WHERE for_deletion');
        $this->addSql('ALTER TABLE phone_sign_ins DROP CONSTRAINT phone_sign_in_one_way_in');
        $this->addSql('ALTER TABLE phone_sign_ins ADD CONSTRAINT phone_sign_in_one_way_in CHECK (num_nonnulls(staff_member_id, door_code_id) = 1)');
        $this->addSql('ALTER TABLE phone_sign_ins DROP for_deletion');
        $this->addSql('DROP TABLE apple_authorisations');
        $this->addSql('DROP TABLE account_deletions');
        $this->addSql('ALTER TABLE users DROP deletion_accepted_at');
    }
}
