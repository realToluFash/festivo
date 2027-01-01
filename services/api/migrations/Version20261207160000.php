<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261207160000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return "Android's Custom Tabs attempts are kept per provider, so Google's Confirm it's you returns as Apple's sign-in does.";
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE apple_app_attempts RENAME TO provider_app_attempts');
        $this->addSql('ALTER INDEX uniq_apple_app_attempt_state RENAME TO uniq_provider_app_attempt_state');
        $this->addSql('ALTER INDEX uniq_apple_app_attempt_handle RENAME TO uniq_provider_app_attempt_handle');
        // Every row so far is Apple's: the default backfills them, then goes, so each new row names its provider.
        $this->addSql("ALTER TABLE provider_app_attempts ADD provider VARCHAR(32) DEFAULT 'apple' NOT NULL");
        $this->addSql('ALTER TABLE provider_app_attempts ALTER provider DROP DEFAULT');
    }

    public function down(Schema $schema): void
    {
        $this->addSql("DELETE FROM provider_app_attempts WHERE provider <> 'apple'");
        $this->addSql('ALTER TABLE provider_app_attempts DROP provider');
        $this->addSql('ALTER INDEX uniq_provider_app_attempt_handle RENAME TO uniq_apple_app_attempt_handle');
        $this->addSql('ALTER INDEX uniq_provider_app_attempt_state RENAME TO uniq_apple_app_attempt_state');
        $this->addSql('ALTER TABLE provider_app_attempts RENAME TO apple_app_attempts');
    }
}
