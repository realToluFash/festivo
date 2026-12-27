<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Audit\AuditPruner;
use App\Audit\AuditRetention;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Actor;
use App\Enum\Plan;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\WatchesDeletedBatches;
use DateTimeImmutable;
use Doctrine\ORM\EntityManagerInterface;
use LogicException;
use PHPUnit\Framework\Attributes\Test;
use Psl\Str;
use Psl\Type;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\Uid\Uuid;

final class AuditEntryPruneTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use WatchesDeletedBatches;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string RUN = '2028-03-10 03:45:00';

    /** 2028 is a leap year, so 365 days before is not the same date a year earlier. */
    private const array AROUND_THE_CUTOFF = [
        'a second before' => '2027-03-11 03:44:59',
        'at' => '2027-03-11 03:45:00',
        'a second after' => '2027-03-11 03:45:01',
    ];

    #[Test]
    public function onlyEntriesRecordedBeforeTheCutoffGoOnEveryPlanAndWithNoOrganisation(): void
    {
        $owner = $this->member();
        $free = $this->organisation($owner, 'Free Events');
        $enterprise = $this->organisation($owner, 'Enterprise Events');
        self::service(PlanChanger::class)->change($enterprise, Plan::Enterprise, 'Ada at Soirely', 'A test needs it.');
        self::service(EntityManagerInterface::class)->flush();
        self::service(EntityManagerInterface::class)->getConnection()->executeStatement('DELETE FROM audit_entries');

        foreach (['free' => $free->getId(), 'enterprise' => $enterprise->getId(), 'account' => null] as $whose => $organisationId) {
            foreach (self::AROUND_THE_CUTOFF as $when => $at) {
                $this->entry(Str\format('%s, %s', $whose, $when), $at, $organisationId);
            }
        }

        self::assertSame("Run started 2028-03-10T03:45:00Z, cutoff 2027-03-11T03:45:00Z: deleted 3 audit entries.\n", $this->runAt(self::RUN));
        self::assertSame(
            ['account, a second after', 'account, at', 'enterprise, a second after', 'enterprise, at', 'free, a second after', 'free, at'],
            self::kept(),
        );
    }

    #[Test]
    public function theFirstRunTakesTheBacklogInBatchesAndARetryAtTheSameCutoffTakesNothing(): void
    {
        foreach (['2026-10-11 09:00:00', '2026-11-01 09:00:00', '2026-12-01 09:00:00', '2027-01-01 09:00:00'] as $at) {
            $this->entry('overdue', $at);
        }
        $this->entry('kept', self::AROUND_THE_CUTOFF['at']);
        $cutoff = AuditRetention::cutoff(new DateTimeImmutable(self::RUN));
        self::watchDeletesFrom('audit_entries');
        self::planSubqueriesOncePerRow();

        self::assertSame(4, self::service(AuditPruner::class)->prune($cutoff, 2));
        self::assertSame([2, 2, 0], self::deletedBatches());
        self::assertSame(['kept'], self::kept());
        self::assertSame(0, self::service(AuditPruner::class)->prune($cutoff, 2));
        self::assertSame(['kept'], self::kept());
    }

    #[Test]
    public function anEmptyRunSucceeds(): void
    {
        self::assertStringContainsString('deleted 0 audit entries.', $this->runAt(self::RUN));
    }

    #[Test]
    public function theCutoffIsReadInUtcWhateverZoneTheRunIsIn(): void
    {
        self::assertSame(
            '2027-03-11 03:45:00 UTC',
            AuditRetention::cutoff(new DateTimeImmutable('2028-03-10 04:45:00 +01:00'))->format('Y-m-d H:i:s T'),
        );
    }

    private function runAt(string $now): string
    {
        self::mockTime(new DateTimeImmutable($now));
        $command = new CommandTester(new Application(self::$kernel ?? throw new LogicException('No kernel.'))->find('app:prune-audit-entries'));

        self::assertSame(Command::SUCCESS, $command->execute([]));

        return $command->getDisplay(true);
    }

    private function entry(string $target, string $at, ?Uuid $organisationId = null): void
    {
        $entityManager = self::service(EntityManagerInterface::class);
        $entityManager->persist(new AuditEntry(
            Actor::User,
            Uuid::v7(),
            'Folake Adeyemi',
            null === $organisationId ? 'Account' : 'Organisation',
            $organisationId ?? Uuid::v7(),
            'test.recorded',
            ['name' => ['Folake', 'Folake A.']],
            '203.0.113.7',
            occurredAt: new DateTimeImmutable($at),
            organisationId: $organisationId,
            target: $target,
            userAgent: 'Mozilla/5.0',
        ));
        $entityManager->flush();
    }

    /** @return list<string> read from the table itself, past anything the application filters */
    private static function kept(): array
    {
        return Type\vec(Type\string())->coerce(self::service(EntityManagerInterface::class)->getConnection()->fetchFirstColumn(
            "SELECT target FROM audit_entries WHERE action = 'test.recorded' ORDER BY target",
        ));
    }

    private function member(): User
    {
        $user = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake Adeyemi', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function organisation(User $owner, string $name): Organisation
    {
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, 'NG', 'Africa/Lagos');
        self::service(EntityManagerInterface::class)->flush();

        return $organisation;
    }
}
