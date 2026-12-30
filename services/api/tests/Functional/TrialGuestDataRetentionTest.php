<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Billing\Contract\ContractRecorder;
use App\Domain\Billing\Contract\Model\ContractDetails;
use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Entity\Contract;
use App\Entity\EmailDomain;
use App\Entity\Event;
use App\Entity\GuestDataHold;
use App\Entity\GuestDataRetention;
use App\Entity\Organisation;
use App\Entity\SupportGrant;
use App\Entity\User;
use App\Enum\PaymentTerms;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Enum\SupportPermission;
use App\Http\IdempotencyKey;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\SubscriptionRepository;
use App\Repository\TrialRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OffersEnterpriseTrials;
use App\Tests\Traits\RunsGuestDataRetention;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\HttpFoundation\Request;

/** A staff Enterprise trial is not being on Enterprise for guest data: an organisation under the fixed period stays under it until a contract (sc-165328). */
final class TrialGuestDataRetentionTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OffersEnterpriseTrials;
    use RunsGuestDataRetention;

    private const string NOW = '2026-10-17T13:20:00+00:00';

    private const string RUN_AT = '2026-10-24T13:20:00+00:00';

    private const string MIGRATION = 'DoctrineMigrations\Version20261213200000';

    private const string DOWNGRADED = 'mail.plan_downgraded';

    private User $staff;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::NOW));
        self::offerEnterpriseTrialsNow();
        $this->owner = $this->account('ada@lumen.pt', 'Europe/Lisbon');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Lumen', 'PT', 'Europe/Lisbon');
        $this->staff = $this->account('ana@soirely.test', 'Europe/London');
        self::em()->persist(new SupportGrant($this->staff, SupportPermission::Billing));
        self::em()->flush();
    }

    #[Test]
    public function aTrialKeepsTheFixedPeriodItsNextRunAndItsScheduleAndEveryChangeIsRefused(): void
    {
        $due = $this->ended("Adunni & Femi's wedding", '2025-10-20T13:20:00+00:00');
        $guest = $this->guest($due, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->shipped();
        self::service(GuestDataRetentions::class)->runDue();

        $this->startTrial();

        $admin = $this->member('julien@lumen.pt', SeededRole::Admin, 'Europe/Lisbon');
        foreach ([$this->owner, $admin] as $reader) {
            $page = $this->as($reader, 'GET', $this->path());
            self::assertSame(200, $this->statusCode(), Json\encode($page));
            self::assertSame(['free', 365, null], [$page['plan'], $page['periodDays'], $page['firstRun']]);
            self::assertSame(self::RUN_AT, $this->nextRunAt($page), 'the next run is not cancelled');
            self::assertSame([$due], $this->nextRunIds($page));
        }

        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        self::assertSame(['plan_required', 403], [$this->code(), $this->statusCode()]);
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => null]);
        self::assertSame(['plan_required', 403], [$this->code(), $this->statusCode()]);
        $this->as($this->owner, 'POST', $this->path('/holds'), ['eventId' => $due, 'reason' => 'A claim.']);
        self::assertSame(['plan_required', 403], [$this->code(), $this->statusCode()]);
        $this->as($this->owner, 'DELETE', $this->path('/holds/' . $due));
        self::assertSame(['plan_required', 403], [$this->code(), $this->statusCode()]);
        self::assertSame([], self::service(GuestDataRetentions::class)->holds($this->fresh()));
        self::assertNull($this->retention()->getPeriodDays(), 'nothing is saved');

        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::assertSame(1, self::service(GuestDataRetentions::class)->runDue());
        self::assertNull($this->guestRow($guest)['full_name']);
        self::assertSame('2026-10-31T13:20:00+00:00', $this->nextRunAt($this->as($this->owner, 'GET', $this->path())), 'every 7 × 24 hours on the schedule it had');
    }

    #[Test]
    public function anOrganisationTrialledBeforeItsFirstRunIsGivenTheFixedPeriodWithItsFirstRunAWeekAfterItWasCreated(): void
    {
        $this->startTrial();
        self::assertNull(self::service(GuestDataRetentions::class)->retentionOf($this->fresh()));

        self::service(GuestDataRetentions::class)->runDue();

        $retention = $this->retention();
        self::assertTrue($retention->hasFixedPeriod());
        self::assertEquals($this->fresh()->getCreatedAt()->modify('+7 days'), $retention->getRunAt());
    }

    #[Test]
    public function aTrialExtendedThenEndedLeavesTheRunsAt365DaysAndItsSwitchOffEmailNamesNoGuestDataDeletion(): void
    {
        $this->shipped();
        self::service(GuestDataRetentions::class)->runDue();
        $this->startTrial();
        $domain = new EmailDomain($this->fresh(), 'lumen.pt', 'k7q2m9x4c8rt5bn3wd6jp1hz0ys5gfa', new DateTimeImmutable(self::NOW));
        $domain->found(new DateTimeImmutable(self::NOW));
        self::em()->persist($domain);
        self::em()->flush();

        $this->as($this->staff, 'POST', $this->trialPath() . '/extension', ['days' => 3, 'reason' => 'More time for the pilot.']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $extended = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['free', 365, self::RUN_AT], [$extended['plan'], $extended['periodDays'], $this->nextRunAt($extended)]);

        $later = $this->ended('Lumen Studio launch', '2025-11-12T09:00:00+00:00');
        $guest = $this->guest($later, 'Bola Ade', 'bola@example.com');
        self::mockTime(new DateTimeImmutable('2026-11-19T13:20:00+00:00'));
        $runs = 0;
        do {
            $ran = self::service(GuestDataRetentions::class)->runDue();
            $runs += $ran;
        } while ($ran > 0);
        self::assertSame(4, $runs, 'the runs of 24 and 31 Oct, and 7 and 14 Nov');
        $trial = self::service(TrialRepository::class)->findRunningOf($this->organisation->getId()) ?? self::fail('No trial is running.');
        self::service(EnterpriseTrials::class)->end($trial);
        self::em()->clear();

        self::assertSame(Plan::Free, self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId())->getPlan());
        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['free', 365, '2026-11-21T13:20:00+00:00'], [$page['plan'], $page['periodDays'], $this->nextRunAt($page)], 'the runs go on on the same schedule');
        self::assertNull($this->guestRow($guest)['full_name'], 'erased 365 days after its end, during the trial');
        $bodies = $this->mailBodies(self::DOWNGRADED);
        self::assertCount(1, $bodies);
        self::assertStringContainsString('Email domains', $bodies[0]);
        self::assertStringNotContainsString('Delete guest data after an event', $bodies[0]);
    }

    #[Test]
    public function aContractSavedDuringATrialWithAFirstDayAfterItsEndEndsTheFixedPeriodWhenItIsSaved(): void
    {
        $old = $this->ended("Adunni & Femi's wedding", '2025-01-10T20:00:00+00:00');
        $guest = $this->guest($old, 'Adaeze Okonkwo', 'adaeze@example.com');
        $this->shipped();
        self::service(GuestDataRetentions::class)->runDue();
        $this->startTrial();

        $this->saveContract('2026-11-20', '2027-11-19');

        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['enterprise', null, null], [$page['plan'], $page['periodDays'], $page['nextRun']], 'Off by default, with the next run cancelled');
        self::assertFalse($this->retention()->hasFixedPeriod());
        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::assertSame(0, self::service(GuestDataRetentions::class)->runDue());
        self::assertNotNull($this->guestRow($guest)['full_name']);
    }

    #[Test]
    public function anOrganisationThatLeftEnterpriseKeepsItsOwnRetentionThroughATrialAsBuilt(): void
    {
        $this->moveTo(Plan::Enterprise);
        $this->as($this->owner, 'PUT', $this->path(), ['periodDays' => 90]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->moveTo(Plan::Free);
        self::assertSame(['left', 90], $this->planAndPeriod());

        $this->startTrial();
        self::service(GuestDataRetentions::class)->runDue();
        $during = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['enterprise', 90], [$during['plan'], $during['periodDays']]);
        self::assertNotNull($during['nextRun'], 'its period runs again on the trial');

        self::mockTime(new DateTimeImmutable('2026-11-16T13:20:00+00:00'));
        $trial = self::service(TrialRepository::class)->findRunningOf($this->organisation->getId()) ?? self::fail('No trial is running.');
        self::service(EnterpriseTrials::class)->end($trial);
        self::em()->clear();

        self::assertSame(['left', 90], $this->planAndPeriod());
        self::assertStringContainsString('Delete guest data after an event', $this->mailBodies(self::DOWNGRADED)[0]);
    }

    #[Test]
    public function anOrganisationOnlyEverTrialledIsBackUnderTheFixedPeriodWithItsNoticeAndOneAlsoOnEnterpriseByContractOrPlanIsNotTouched(): void
    {
        $due = $this->ended("Adunni & Femi's wedding", '2025-10-20T13:20:00+00:00');
        $this->startTrial();
        $this->asBeforeThisShipped($this->organisation, $due);
        $ended = $this->otherOrganisation('bea@ire.events', 'Ìrè Events');
        $this->startTrial($ended);
        $this->asBeforeThisShipped($ended, null);
        self::mockTime(new DateTimeImmutable('2026-11-16T13:20:00+00:00'));
        self::service(EnterpriseTrials::class)->end(self::service(TrialRepository::class)->findRunningOf($ended->getId()) ?? self::fail('No trial.'));
        self::mockTime(new DateTimeImmutable(self::NOW));
        $byPlan = $this->otherOrganisation('chi@casa.lumen', 'Casa Lumen');
        self::service(PlanChanger::class)->change($byPlan, Plan::Enterprise, 'Ada at Soirely', 'A test needs it.');
        self::service(PlanChanger::class)->change($byPlan, Plan::Free, 'Ada at Soirely', 'A test needs it.');
        $this->startTrial($byPlan);
        $this->asBeforeThisShipped($byPlan, null);
        $byContract = $this->otherOrganisation('dayo@ayo.events', 'Ayo Events');
        $this->startTrial($byContract);
        $this->asBeforeThisShipped($byContract, null);
        $this->contractFor($byContract);

        $this->migrate();

        self::assertSame(
            [[true, null, 0], [true, null, 0], [false, 90, 0], [false, 90, 0]],
            Vec\map([$this->organisation, $ended, $byPlan, $byContract], $this->state(...)),
        );
        self::service(GuestDataRetentions::class)->runDue();
        $page = $this->as($this->owner, 'GET', $this->path());
        self::assertSame(['free', 365, self::RUN_AT, [$due]], [$page['plan'], $page['periodDays'], $this->nextRunAt($page), $this->nextRunIds($page)], 'its first run 7 × 24 hours after it ships');
        self::assertSame([], $page['held'], 'a hold set during the trial no longer applies');
        self::assertCount(1, $this->notices(), 'sent at once, as its event qualifies');
    }

    /** As a trial left it before this shipped: its fixed period ended, with a period and, given an event, a hold. */
    private function asBeforeThisShipped(Organisation $organisation, ?string $held): void
    {
        $connection = self::service(Connection::class);
        $connection->executeStatement('DELETE FROM guest_data_retentions WHERE organisation_id = :id', ['id' => $organisation->getId()->toRfc4122()]);
        $retention = new GuestDataRetention(self::em()->find(Organisation::class, $organisation->getId()) ?? self::fail('gone'), false);
        $retention->setPeriod(90);
        self::em()->persist($retention);

        if (null !== $held) {
            $event = self::em()->find(Event::class, $held) ?? self::fail('no event');
            self::em()->persist(new GuestDataHold($event, self::em()->find(User::class, $this->owner->getId()) ?? self::fail('gone'), new DateTimeImmutable(self::NOW), 'A claim.'));
        }

        self::em()->flush();
    }

    /** @return array{bool, ?int, int} whether its period is fixed, the period, and how many events it holds back */
    private function state(Organisation $organisation): array
    {
        $id = $organisation->getId()->toRfc4122();
        $row = Type\shape(['fixed_period' => Type\bool(), 'period_days' => Type\nullable(Type\int())], true)->coerce(
            self::service(Connection::class)->fetchAssociative('SELECT fixed_period, period_days FROM guest_data_retentions WHERE organisation_id = :id', ['id' => $id]),
        );

        return [$row['fixed_period'], $row['period_days'], (int) self::service(Connection::class)->fetchOne('SELECT count(*) FROM guest_data_holds WHERE organisation_id = :id', ['id' => $id])];
    }

    private function otherOrganisation(string $address, string $name): Organisation
    {
        $organisation = self::service(OrganisationFounder::class)->found($this->account($address, 'Europe/London'), $name, 'GB', 'Europe/London');
        self::em()->flush();

        return $organisation;
    }

    private function startTrial(?Organisation $organisation = null): void
    {
        $this->as($this->staff, 'POST', $this->trialPath($organisation), ['reason' => 'Pilot agreed with Julien.']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
    }

    private function contractFor(Organisation $organisation): void
    {
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($organisation->getId());
        self::em()->persist(new Contract(
            $subscription->getOrganisation(),
            $subscription->getBillingAccount(),
            $subscription->getCatalogueVersion(),
            new DateTimeImmutable('2026-12-20'),
            new DateTimeImmutable('2027-12-19'),
            249000,
            $subscription->getBillingAccount()->getCurrency(),
            null,
            null,
            PaymentTerms::Net30,
            null,
            ['finance@ayo.events'],
            $this->staff->getId(),
            'Ana Lima',
            'Signed after the pilot.',
        ));
        self::em()->flush();
    }

    private function saveContract(string $startsOn, string $endsOn): void
    {
        $answers = [
            ['data' => []],
            ['data' => ['id' => 'ctm_1']],
            ['data' => []],
            ['data' => ['id' => 'add_1']],
            ['data' => ['id' => 'txn_1', 'status' => 'billed', 'invoice_number' => 'SOI-txn_1', 'billed_at' => self::NOW, 'updated_at' => self::NOW, 'currency_code' => 'USD', 'custom_data' => ['contract_id' => 'a contract'], 'details' => ['totals' => ['grand_total' => '249000']]]],
        ];
        $http = new MockHttpClient(static function () use (&$answers): MockResponse {
            return new MockResponse(Json\encode(\array_shift($answers) ?? ['data' => []]));
        });
        self::getContainer()->set(PaddleApi::class, new PaddleApi($http, self::em(), self::service(PaddleSubscriptions::class), self::service(PaddleInvoices::class), self::service(ClockInterface::class), 'https://paddle.test', 'test-key'));

        self::service(ContractRecorder::class)->record($this->fresh(), self::em()->find(User::class, $this->staff->getId()) ?? self::fail('gone'), new ContractDetails(
            new DateTimeImmutable($startsOn),
            new DateTimeImmutable($endsOn),
            249000,
            null,
            null,
            PaymentTerms::Net30,
            null,
            ['finance@lumen.pt'],
            'Signed after the pilot.',
        ), IdempotencyKey::sent(Request::create('/contracts', 'POST', server: ['HTTP_IDEMPOTENCY_KEY' => 'trial-contract']), 255, 'A key.'));
        self::em()->clear();
    }

    /** As sc-150569's migration leaves an organisation that exists when the fixed period ships. */
    private function shipped(): void
    {
        self::em()->persist(new GuestDataRetention($this->fresh(), true));
        self::em()->flush();
    }

    /** @return array{mixed, mixed} */
    private function planAndPeriod(): array
    {
        $page = $this->as($this->owner, 'GET', $this->path());

        return [$page['plan'], $page['periodDays']];
    }

    /** @param array<string, mixed> $page */
    private function nextRunAt(array $page): ?string
    {
        return null === $page['nextRun'] ? null : Type\shape(['at' => Type\string()], true)->coerce($page['nextRun'])['at'];
    }

    private function retention(): GuestDataRetention
    {
        self::em()->clear();

        return self::service(GuestDataRetentions::class)->retentionOf($this->fresh()) ?? self::fail('no retention');
    }

    private function fresh(): Organisation
    {
        return self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone');
    }

    /** @return list<string> */
    private function mailBodies(string $type): array
    {
        return Vec\map(
            Type\vec(Type\string())->coerce(self::service(Connection::class)->fetchFirstColumn('SELECT payload::text FROM scheduled_notifications WHERE type = ? ORDER BY created_at, id', [$type])),
            static fn (string $payload): string => Type\string()->coerce(Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($payload))['body'] ?? null),
        );
    }

    private function trialPath(?Organisation $organisation = null): string
    {
        return '/api/support/organisations/' . ($organisation ?? $this->organisation)->getId()->toRfc4122() . '/trial';
    }

    private function migrate(): void
    {
        $factory = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class);
        $migration = $factory->getMigrationRepository()->getMigration(new Version(self::MIGRATION))->getMigration();
        $migration->up(new Schema());

        foreach ($migration->getSql() as $query) {
            self::service(Connection::class)->executeStatement($query->getStatement());
        }

        self::em()->clear();
    }
}
