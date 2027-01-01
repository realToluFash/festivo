<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261202094500 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Enterprise contracts paid by the provider\'s invoice, their invoices, and the staff who may set them up (sc-613).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql(<<<'SQL'
            CREATE TABLE support_grants (
                id          UUID NOT NULL,
                user_id     UUID NOT NULL,
                permission  VARCHAR(20) NOT NULL,
                created_at  TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at  TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_support_grant_user_permission ON support_grants (user_id, permission)');
        $this->addSql('CREATE INDEX IDX_EC572726A76ED395 ON support_grants (user_id)');
        $this->addSql('ALTER TABLE support_grants ADD CONSTRAINT FK_EC572726A76ED395 FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE contracts (
                id                     UUID NOT NULL,
                organisation_id        UUID NOT NULL,
                billing_account_id     UUID NOT NULL,
                catalogue_version_id   UUID NOT NULL,
                starts_on              DATE NOT NULL,
                ends_on                DATE NOT NULL,
                price                  BIGINT NOT NULL,
                currency               VARCHAR(3) NOT NULL,
                discount_basis_points  INT DEFAULT NULL,
                discount_reason        VARCHAR(2000) DEFAULT NULL,
                payment_terms          VARCHAR(10) NOT NULL,
                purchase_order         VARCHAR(1000) DEFAULT NULL,
                billing_contacts       JSONB NOT NULL,
                agent_id               UUID NOT NULL,
                agent_name             VARCHAR(255) NOT NULL,
                reason                 VARCHAR(2000) NOT NULL,
                started_at             TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                renewal_reminded_at    TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                ended_at               TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                created_at             TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at             TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE INDEX idx_contract_organisation ON contracts (organisation_id, starts_on)');
        $this->addSql('CREATE INDEX IDX_950A9739E6B1585 ON contracts (organisation_id)');
        $this->addSql('CREATE INDEX IDX_950A973170C302B ON contracts (billing_account_id)');
        $this->addSql('CREATE INDEX IDX_950A973300AACFB ON contracts (catalogue_version_id)');
        $this->addSql('ALTER TABLE contracts ADD CONSTRAINT FK_950A9739E6B1585 FOREIGN KEY (organisation_id) REFERENCES organisations (id) ON DELETE CASCADE NOT DEFERRABLE');
        $this->addSql('ALTER TABLE contracts ADD CONSTRAINT FK_950A973170C302B FOREIGN KEY (billing_account_id) REFERENCES billing_accounts (id) NOT DEFERRABLE');
        $this->addSql('ALTER TABLE contracts ADD CONSTRAINT FK_950A973300AACFB FOREIGN KEY (catalogue_version_id) REFERENCES catalogue_versions (id) ON DELETE RESTRICT NOT DEFERRABLE');

        $this->addSql(<<<'SQL'
            CREATE TABLE contract_invoices (
                id                   UUID NOT NULL,
                contract_id          UUID NOT NULL,
                provider_ref         VARCHAR(255) NOT NULL,
                total                BIGINT NOT NULL,
                owed                 BIGINT NOT NULL,
                currency             VARCHAR(3) NOT NULL,
                issued_at            TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                due_on               DATE NOT NULL,
                status               VARCHAR(20) NOT NULL,
                provider_updated_at  TIMESTAMP(0) WITHOUT TIME ZONE DEFAULT NULL,
                emailed_on_day       INT DEFAULT NULL,
                created_at           TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                updated_at           TIMESTAMP(0) WITHOUT TIME ZONE NOT NULL,
                PRIMARY KEY (id)
            )
            SQL);
        $this->addSql('CREATE UNIQUE INDEX uniq_contract_invoice_provider_ref ON contract_invoices (provider_ref)');
        $this->addSql('CREATE INDEX idx_contract_invoice_contract ON contract_invoices (contract_id)');
        $this->addSql('ALTER TABLE contract_invoices ADD CONSTRAINT FK_FF98346A2576E0FD FOREIGN KEY (contract_id) REFERENCES contracts (id) ON DELETE CASCADE NOT DEFERRABLE');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE contract_invoices');
        $this->addSql('DROP TABLE contracts');
        $this->addSql('DROP TABLE support_grants');
    }
}
