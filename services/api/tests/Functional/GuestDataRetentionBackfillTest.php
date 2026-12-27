<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Enum\Plan;
use App\Tests\FunctionalTestCase;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use PHPUnit\Framework\Attributes\Test;

/** The backfill that decides, for every organisation when the fixed period ships, whether its guests start being erased (sc-150569). */
final class GuestDataRetentionBackfillTest extends FunctionalTestCase
{
    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string MIGRATION = 'DoctrineMigrations\Version20261213190000';

    #[Test]
    public function onlyAnOrganisationNeverOnEnterpriseGetsTheFixedPeriod(): void
    {
        $never = $this->organisation('never@lumen.pt', 'Lumen');
        $now = $this->organisation('now@ire.events', 'Ìrè Events');
        $left = $this->organisation('left@casa.lumen', 'Casa Lumen');
        $this->moveTo($now, Plan::Enterprise);
        $this->moveTo($left, Plan::Enterprise);
        $this->moveTo($left, Plan::Free);
        $connection = self::em()->getConnection();
        $connection->executeStatement('DELETE FROM guest_data_retentions');
        $connection->executeStatement('ALTER TABLE guest_data_retentions DROP fixed_period');

        $this->migrate();

        self::assertSame(
            ['never' => [true], 'now' => [false], 'left' => [false]],
            ['never' => $this->fixed($never), 'now' => $this->fixed($now), 'left' => $this->fixed($left)],
        );
    }

    private function organisation(string $address, string $name): string
    {
        $owner = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::em()->flush();
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, 'PT', 'Europe/Lisbon');
        self::em()->flush();

        return $organisation->getId()->toRfc4122();
    }

    private function moveTo(string $id, Plan $plan): void
    {
        $organisation = self::em()->find(Organisation::class, $id) ?? self::fail('gone');
        self::service(PlanChanger::class)->change($organisation, $plan, 'Ada at Soirely', 'A test needs it.');
        self::em()->flush();
    }

    /** @return list<mixed> its one row's flag, so a missing row reads as no flag rather than as false */
    private function fixed(string $id): array
    {
        return self::em()->getConnection()->fetchFirstColumn('SELECT fixed_period FROM guest_data_retentions WHERE organisation_id = :id', ['id' => $id]);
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
