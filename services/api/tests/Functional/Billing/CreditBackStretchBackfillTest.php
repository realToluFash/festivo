<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Tests\FunctionalTestCase;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use PHPUnit\Framework\Attributes\Test;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** sc-169340: a credit back made before it kept its stretch covers the day it names in its organisation's time zone when the change is deployed. */
final class CreditBackStretchBackfillTest extends FunctionalTestCase
{
    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string MIGRATION = 'DoctrineMigrations\Version20261214150000';

    #[Test]
    public function eachOldCreditBackCoversItsDayInItsOrganisationsTimeZone(): void
    {
        $lagos = $this->found('Ìrè Lagos', 'NG', 'Africa/Lagos');
        $kolkata = $this->found('Ìrè Kolkata', 'IN', 'Asia/Kolkata');
        $alone = Uuid::v7()->toRfc4122();
        $connection = self::em()->getConnection();
        $connection->executeStatement('DROP INDEX idx_credit_correction_stretch');
        $connection->executeStatement('ALTER TABLE credit_corrections DROP CONSTRAINT credit_correction_line, DROP covers_from, DROP covers_until');
        $connection->executeStatement(<<<'SQL'
            ALTER TABLE credit_corrections ADD CONSTRAINT credit_correction_line CHECK (
                (kind = 'grant' AND channel IS NULL AND line_date IS NULL AND line_units IS NULL)
                OR (kind = 'credit_back' AND channel IN ('whatsapp', 'sms') AND line_date IS NOT NULL AND line_units IS NOT NULL)
            )
            SQL);
        $connection->executeStatement(<<<'SQL'
            INSERT INTO billing_accounts (id, contact_email, currency, country_code, created_at, updated_at)
            VALUES (:id, 'gone@ire.events', 'GBP', 'GB', NOW(), NOW())
            SQL, ['id' => $alone]);

        $fromLagos = $this->creditBack($this->accountOf($lagos), $lagos->getId()->toRfc4122());
        $goneBesideKolkata = $this->creditBack($this->accountOf($kolkata), Uuid::v7()->toRfc4122());
        $goneAlone = $this->creditBack($alone, Uuid::v7()->toRfc4122());
        $grant = Uuid::v7()->toRfc4122();
        $connection->executeStatement(<<<'SQL'
            INSERT INTO credit_corrections (id, billing_account_id, organisation_id, kind, credits, reason, status, asked_by_name, asked_at)
            VALUES (:id, :account, :organisation, 'grant', 10, 'Goodwill', 'applied', 'Ana Lima', NOW())
            SQL, ['id' => $grant, 'account' => $this->accountOf($lagos), 'organisation' => $lagos->getId()->toRfc4122()]);
        $this->migrate();

        self::assertSame(['2026-12-06 23:00:00', '2026-12-07 23:00:00'], $this->stretchOf($fromLagos));
        self::assertSame(['2026-12-06 18:30:00', '2026-12-07 18:30:00'], $this->stretchOf($goneBesideKolkata), 'gone, on the time zone of the organisation still paying');
        self::assertSame(['2026-12-07 00:00:00', '2026-12-08 00:00:00'], $this->stretchOf($goneAlone), 'gone with none left, on UTC');
        self::assertSame([null, null], $this->stretchOf($grant));
    }

    private function found(string $name, string $country, string $timeZone): Organisation
    {
        $owner = self::service(UserRegistrar::class)->register(Uuid::v7()->toRfc4122() . '@ire.events', 'Funmi Adeyemi', self::PASSWORD)->user;
        self::em()->flush();
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, $country, $timeZone);
        self::em()->flush();

        return $organisation;
    }

    private function accountOf(Organisation $organisation): string
    {
        return Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?', [$organisation->getId()->toRfc4122()]));
    }

    private function creditBack(string $account, string $organisation): string
    {
        $id = Uuid::v7()->toRfc4122();
        self::em()->getConnection()->executeStatement(<<<'SQL'
            INSERT INTO credit_corrections (id, billing_account_id, organisation_id, kind, credits, channel, line_date, line_units, reason, status, asked_by_name, asked_at)
            VALUES (:id, :account, :organisation, 'credit_back', 20, 'whatsapp', '2026-12-07', 10, 'Failed sends', 'applied', 'Ana Lima', NOW())
            SQL, ['id' => $id, 'account' => $account, 'organisation' => $organisation]);

        return $id;
    }

    /** @return array{0: ?string, 1: ?string} */
    private function stretchOf(string $id): array
    {
        $row = Type\shape(['covers_from' => Type\nullable(Type\string()), 'covers_until' => Type\nullable(Type\string())])->coerce(
            self::em()->getConnection()->fetchAssociative('SELECT covers_from, covers_until FROM credit_corrections WHERE id = ?', [$id]),
        );

        return [$row['covers_from'], $row['covers_until']];
    }

    private function migrate(): void
    {
        $factory = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class);
        $migration = $factory->getMigrationRepository()->getMigration(new Version(self::MIGRATION))->getMigration();
        $migration->up(new Schema());

        foreach ($migration->getSql() as $query) {
            self::em()->getConnection()->executeStatement($query->getStatement());
        }

        self::em()->clear();
    }
}
