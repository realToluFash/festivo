<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Contract\ContractRecorder;
use App\Domain\Billing\Contract\ContractTerms;
use App\Domain\Billing\Contract\Model\ContractDetails;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Billing\Trial\Command\RunTrialsCommand;
use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\EnterpriseSettings;
use App\Domain\User\UserRegistrar;
use App\Entity\Contract;
use App\Entity\EmailDomain;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Entity\SupportGrant;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\NotificationDeliveryStatus;
use App\Enum\PaymentTerms;
use App\Enum\Plan;
use App\Enum\PlanFeature;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Enum\SupportPermission;
use App\Http\IdempotencyKey;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\SubscriptionRepository;
use App\Repository\TrialRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OffersEnterpriseTrials;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\HttpFoundation\Request;

/** sc-147457: staff give an organisation one 30-day Enterprise trial on the manual rail, extend it once by up to 30 days, and at its end it returns to Free unless a contract replaced it. */
final class TrialTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OffersEnterpriseTrials;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string STARTED = '2026-12-11T10:42:00+00:00';

    private User $owner;
    private User $staff;
    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::STARTED));
        self::offerEnterpriseTrialsNow();
        $this->owner = self::service(UserRegistrar::class)->register('owner@casalumen.test', 'Funmi Adeyemi', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Casa Lumen', 'GB', 'Europe/London');
        $this->staff = self::service(UserRegistrar::class)->register('ana@soirely.test', 'Ana Lima', self::PASSWORD)->user;
        self::onboard($this->staff, withOrganisation: false);
        self::em()->persist(new SupportGrant($this->staff, SupportPermission::Billing));
        self::em()->flush();
    }

    #[Test]
    public function staffStartATrialThatPutsTheOrganisationOnEnterpriseForThirtyDaysWithNoCardAuditedAsSoirelySupport(): void
    {
        self::assertSame('never', $this->trialFact()['state']);

        $body = $this->as($this->staff, 'POST', $this->trialPath(), ['reason' => 'Pilot agreed with Julien.']);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame('2027-01-10T10:42:00+00:00', $body['endsAt']);
        $subscription = $this->subscription();
        self::assertSame([Plan::Enterprise, SubscriptionSource::Manual, null, '2027-01-10T10:42:00+00:00'], [
            $subscription->getPlan(),
            $subscription->getSource(),
            $subscription->getExternalRef(),
            $subscription->getPeriodEnd()?->format(\DATE_ATOM),
        ]);

        $audit = Type\shape(['actor_type' => Type\string(), 'actor_label' => Type\string(), 'changes' => Type\string()], true)->coerce(self::connection()->fetchAssociative("SELECT actor_type, actor_label, changes::text AS changes FROM audit_entries WHERE action = 'organisation.trial_started'"));
        self::assertSame(['agent', 'Ana Lima'], [$audit['actor_type'], $audit['actor_label']]);
        self::assertSame(
            ['plan' => ['free', 'enterprise'], 'endsAt' => [null, '2027-01-10T10:42:00+00:00'], 'reason' => [null, 'Pilot agreed with Julien.']],
            Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($audit['changes'])),
        );

        $log = $this->as($this->owner, 'GET', $this->orgPath() . '/audit-log');
        self::assertStringNotContainsString('Ana Lima', Json\encode($log), 'the organisation sees Soirely support, never the agent');

        self::assertSame([['owner@casalumen.test', 'Casa Lumen is on an Enterprise trial until Sunday, 10 Jan 2027']], $this->mails('mail.trial_started'));
        self::assertSame(
            [['owner@casalumen.test', 'Casa Lumen’s Enterprise trial ends on Sunday, 10 Jan 2027', '2027-01-07 10:42:00', '2027-01-10 10:42:00']],
            $this->waiting('mail.trial_ending'),
            'on the one clock, 3 days before the end, and too late at it',
        );

        $plan = $this->as($this->owner, 'GET', $this->orgPath() . '/billing/plan');
        self::assertSame([true, true, false, '2027-01-10T10:42:00+00:00'], [$plan['trial'], $plan['onContract'], $plan['selfServe'], $plan['periodEnd']]);
        self::assertSame(['state' => 'on', 'endsAt' => '2027-01-10T10:42:00+00:00', 'extendedDays' => 0, 'canExtend' => true, 'days' => 30, 'extensionDays' => 30], $this->trialFact());
    }

    #[Test]
    public function aTrialIsExtendedOnceAndTheEndingSoonEmailFollowsTheNewEnd(): void
    {
        $this->started();

        $body = $this->as($this->staff, 'POST', $this->trialPath() . '/extension', ['days' => 14, 'reason' => 'Their launch slipped.']);

        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::assertSame(['2027-01-24T10:42:00+00:00', 14], [$body['endsAt'], $body['extendedDays']]);
        self::assertSame('2027-01-24T10:42:00+00:00', $this->subscription()->getPeriodEnd()?->format(\DATE_ATOM));
        self::assertSame(['state' => 'on', 'endsAt' => '2027-01-24T10:42:00+00:00', 'extendedDays' => 14, 'canExtend' => false, 'days' => 30, 'extensionDays' => 30], $this->trialFact());
        self::assertSame(1, self::connection()->fetchOne("SELECT count(*) FROM audit_entries WHERE action = 'organisation.trial_extended' AND actor_type = 'agent'"));

        self::assertSame(
            [['owner@casalumen.test', 'Casa Lumen’s Enterprise trial ends on Sunday, 24 Jan 2027', '2027-01-21 10:42:00', '2027-01-24 10:42:00']],
            $this->waiting('mail.trial_ending'),
            'the email for the first end is taken back, and one for the new end waits on the clock',
        );
        self::assertSame(1, self::connection()->fetchOne("SELECT count(*) FROM scheduled_notifications WHERE type = 'mail.trial_ending' AND status = 'cancelled'"));
    }

    #[Test]
    public function aSecondExtensionIsRefused(): void
    {
        $this->started();
        $this->as($this->staff, 'POST', $this->trialPath() . '/extension', ['days' => 30, 'reason' => 'Needs more time.']);
        self::assertSame(200, $this->statusCode());

        $body = $this->as($this->staff, 'POST', $this->trialPath() . '/extension', ['days' => 1, 'reason' => 'Once more.']);

        self::assertSame(409, $this->statusCode());
        self::assertSame('This trial has been extended once already.', $body['detail'] ?? null);
        self::assertSame('2027-02-09T10:42:00+00:00', $this->subscription()->getPeriodEnd()?->format(\DATE_ATOM));
    }

    #[Test]
    public function anExtensionOutsideOneToThirtyDaysOrWithoutAReasonIsRefusedUnderTheField(): void
    {
        $this->started();

        foreach ([[null, 'Enter the number of days, from 1 to 30.'], [0, 'Enter a whole number of days from 1 to 30.'], [31, 'Enter a whole number of days from 1 to 30.'], [2.5, 'Enter a whole number of days from 1 to 30.'], ['  ', 'Enter the number of days, from 1 to 30.'], ['2.5', 'Enter a whole number of days from 1 to 30.'], ['1,000', 'Enter a whole number of days from 1 to 30.'], ['1,0', 'Enter a whole number of days from 1 to 30.'], ['7d', 'Enter a whole number of days from 1 to 30.']] as [$days, $message]) {
            $body = $this->as($this->staff, 'POST', $this->trialPath() . '/extension', ['days' => $days, 'reason' => '  ']);

            self::assertSame(422, $this->statusCode());
            self::assertSame([['days', $message], ['reason', 'Enter a reason.']], $this->violations($body));
        }

        self::assertSame('2027-01-10T10:42:00+00:00', $this->subscription()->getPeriodEnd()?->format(\DATE_ATOM));

        $this->as($this->staff, 'POST', $this->trialPath() . '/extension', ['days' => "\u{A0}7 ", 'reason' => 'Typed in the console.']);
        self::assertSame(200, $this->statusCode(), 'sc-169217: the days are read as typed');
        self::assertSame('2027-01-17T10:42:00+00:00', $this->subscription()->getPeriodEnd()?->format(\DATE_ATOM));
    }

    #[Test]
    public function aSecondTrialAndOneOnAPaidPlanAreRefused(): void
    {
        $this->started();
        $this->runTrialsAt('2027-01-10T10:42:00Z');

        $body = $this->as($this->staff, 'POST', $this->trialPath(), ['reason' => 'Again?']);

        self::assertSame(409, $this->statusCode());
        self::assertSame('This organisation has had its trial.', $body['detail'] ?? null);
        self::assertSame('had', $this->trialFact()['state']);

        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('The owner is gone.');
        $paid = self::service(OrganisationFounder::class)->found($owner, 'Paid Events', 'GB', 'Europe/London');
        self::em()->flush();
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($paid->getId());
        $subscription->changePlan(Plan::Enterprise, SubscriptionSource::Invoice);
        self::em()->flush();

        $body = $this->as($this->staff, 'POST', '/api/support/organisations/' . $paid->getId()->toRfc4122() . '/trial', ['reason' => 'Try Enterprise.']);

        self::assertSame(409, $this->statusCode());
        self::assertSame('Only an organisation on Free can start a trial.', $body['detail'] ?? null);
    }

    #[Test]
    public function aTrialEndsInFreeWithSc581sSwitchOffAndItsEmailAndNothingDeleted(): void
    {
        $this->started();
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('The organisation is gone.');
        $domain = new EmailDomain($organisation, 'casalumen.test', 'k7q2m9x4c8rt5bn3wd6jp1hz0ys5gfa', new DateTimeImmutable(self::STARTED));
        $domain->found(new DateTimeImmutable(self::STARTED));
        self::em()->persist($domain);
        self::em()->flush();
        self::assertTrue(self::service(EnterpriseSettings::class)->inForce($organisation, PlanFeature::EmailDomains));

        $this->runTrialsAt('2027-01-10T10:41:00Z');
        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan());

        $this->runTrialsAt('2027-01-10T10:42:00Z');
        $subscription = $this->subscription();
        self::assertSame([Plan::Free, null], [$subscription->getPlan(), $subscription->getPeriodEnd()]);
        self::assertNotNull(self::connection()->fetchOne('SELECT ended_at FROM trials'));
        self::assertSame(1, self::connection()->fetchOne("SELECT count(*) FROM audit_entries WHERE action = 'organisation.plan_changed' AND changes::text LIKE '%enterprise%free%'"));
        self::assertFalse($this->as($this->owner, 'GET', $this->orgPath() . '/billing/plan')['trial']);

        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('The organisation is gone.');
        self::assertFalse(self::service(EnterpriseSettings::class)->inForce($organisation, PlanFeature::EmailDomains), 'switched off');
        self::assertSame(1, self::connection()->fetchOne("SELECT count(*) FROM organisation_email_domains WHERE domain = 'casalumen.test'"), 'and kept');
        self::assertSame([['owner@casalumen.test', 'Casa Lumen is on the free plan']], $this->mails('mail.plan_downgraded'));
        self::assertStringContainsString('- Email domains', $this->mailBodies('mail.plan_downgraded')[0]);
    }

    #[Test]
    public function aTrialExtendedOrEndedSinceTheSweepReadItIsLeftAsItNowIs(): void
    {
        $this->started();
        $trial = self::service(TrialRepository::class)->findRunningOf($this->organisation->getId()) ?? self::fail('No trial is running.');
        self::connection()->executeStatement("UPDATE trials SET ends_at = '2027-01-24 10:42:00'");

        self::mockTime(new DateTimeImmutable('2027-01-10T10:42:00Z'));
        self::service(EnterpriseTrials::class)->end($trial);

        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan());
        self::assertNull(self::connection()->fetchOne('SELECT ended_at FROM trials'));
    }

    #[Test]
    public function aContractSetUpDuringTheTrialReplacesItAtOnce(): void
    {
        $this->started();
        $subscription = $this->subscription();
        $contract = new Contract(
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
            ['finance@casalumen.test'],
            $this->staff->getId(),
            'Ana Lima',
            'Signed after the pilot.',
        );
        self::em()->persist($contract);
        self::em()->flush();

        self::mockTime(new DateTimeImmutable('2026-12-20T09:00:00Z'));
        self::service(ContractTerms::class)->start($contract);
        self::em()->clear();

        $this->runTrialsAt('2027-01-07T10:42:00Z');
        $this->runTrialsAt('2027-01-10T10:42:00Z');

        $subscription = $this->subscription();
        self::assertSame([Plan::Enterprise, SubscriptionSource::Invoice], [$subscription->getPlan(), $subscription->getSource()]);
        self::assertSame([], $this->waiting('mail.trial_ending'));
        self::assertFalse($this->as($this->owner, 'GET', $this->orgPath() . '/billing/plan')['trial']);
    }

    #[Test]
    public function aContractSetUpDuringTheTrialWithItsFirstDayAfterTheTrialsEndReplacesItWhenItIsSetUp(): void
    {
        $this->started();
        self::mockTime(new DateTimeImmutable('2026-12-31T09:00:00Z'));
        $answers = [
            ['data' => []],
            ['data' => ['id' => 'ctm_1']],
            ['data' => []],
            ['data' => ['id' => 'add_1']],
            ['data' => ['id' => 'txn_1', 'status' => 'billed', 'invoice_number' => 'SOI-txn_1', 'billed_at' => '2026-12-31T09:00:00Z', 'updated_at' => '2026-12-31T09:00:00Z', 'currency_code' => 'USD', 'custom_data' => ['contract_id' => 'a contract'], 'details' => ['totals' => ['grand_total' => '249000']]]],
        ];
        $http = new MockHttpClient(static function () use (&$answers): MockResponse {
            return new MockResponse(Json\encode(\array_shift($answers) ?? ['data' => []]));
        });
        self::getContainer()->set(PaddleApi::class, new PaddleApi($http, self::em(), self::service(PaddleSubscriptions::class), self::service(PaddleInvoices::class), self::service(ClockInterface::class), 'https://paddle.test', 'test-key'));
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('The organisation is gone.');
        $staff = self::em()->find(User::class, $this->staff->getId()) ?? self::fail('The staff member is gone.');

        self::service(ContractRecorder::class)->record($organisation, $staff, new ContractDetails(
            new DateTimeImmutable('2027-01-15'),
            new DateTimeImmutable('2028-01-14'),
            249000,
            null,
            null,
            PaymentTerms::Net30,
            null,
            ['finance@casalumen.test'],
            'Signed after the pilot.',
        ), IdempotencyKey::sent(Request::create('/contracts', 'POST', server: ['HTTP_IDEMPOTENCY_KEY' => 'trial-contract']), 255, 'A key.'));

        self::assertSame([], $this->waiting('mail.trial_ending'), 'no ending-soon email follows');
        self::assertNotNull(self::connection()->fetchOne('SELECT ended_at FROM trials'));
        self::assertSame('2027-01-15T00:00:00+00:00', $this->subscription()->getPeriodEnd()?->format(\DATE_ATOM), 'Enterprise until the term takes over, at midnight in London');

        $this->runTrialsAt('2027-01-10T10:42:00Z');

        $subscription = $this->subscription();
        self::assertSame([Plan::Enterprise, SubscriptionSource::Manual], [$subscription->getPlan(), $subscription->getSource()], 'it does not return to Free');
        self::assertSame([], $this->mails('mail.plan_downgraded'));
        $plan = $this->as($this->owner, 'GET', $this->orgPath() . '/billing/plan');
        self::assertSame([false, true, true, false], [$plan['trial'], $plan['onContract'], $plan['awaitsTerm'], $plan['selfServe']]);
        foreach ([
            ['POST', '/billing/checkout', ['plan' => 'enterprise', 'interval' => 'month']],
            ['PUT', '/billing/scheduled-change', ['plan' => 'free']],
            ['POST', '/billing/yearly', null],
        ] as [$method, $path, $body]) {
            $refused = $this->as($this->owner, $method, $this->orgPath() . $path, $body);
            self::assertSame([409, ErrorCode::PlanChangeUnavailable->type()], [$this->statusCode(), $refused['type'] ?? null], $path . ' while the term is to come');
        }
        self::assertSame([Plan::Enterprise, null], [$this->subscription()->getPlan(), $this->subscription()->getScheduledPlan()], 'nothing changed');
        $this->as($this->owner, 'POST', $this->orgPath() . '/billing/enquiry', ['plan' => 'enterprise']);
        self::assertStringContainsString('The contract runs until 14 January 2028.', $this->mailBodies('mail.plan_enquiry')[0] ?? '', 'the contract\'s last day, not its first');

        self::mockTime(new DateTimeImmutable('2027-01-15T00:00:00Z'));
        $contract = self::em()->getRepository(Contract::class)->findOneBy([]) ?? self::fail('The contract is not saved.');
        self::service(ContractTerms::class)->start($contract);

        $subscription = $this->subscription();
        self::assertSame([Plan::Enterprise, SubscriptionSource::Invoice], [$subscription->getPlan(), $subscription->getSource()]);
        self::assertFalse($this->as($this->owner, 'GET', $this->orgPath() . '/billing/plan')['awaitsTerm']);
    }

    #[Test]
    public function staffWithoutTheBillingPermissionGetTheNotFoundTheConsoleGivesAnybodyElse(): void
    {
        $other = self::service(UserRegistrar::class)->register('bea@soirely.test', 'Bea Costa', self::PASSWORD)->user;
        self::onboard($other, withOrganisation: false);

        $this->as($other, 'POST', $this->trialPath(), ['reason' => 'Pilot.']);
        self::assertSame(404, $this->statusCode());
        $this->as($this->owner, 'POST', $this->trialPath(), ['reason' => 'Pilot.']);
        self::assertSame(404, $this->statusCode());
        $this->as($other, 'POST', $this->trialPath() . '/extension', ['days' => 3, 'reason' => 'More.']);
        self::assertSame(404, $this->statusCode());
        self::assertSame(Plan::Free, $this->subscription()->getPlan());
    }

    #[Test]
    public function duringATrialCheckoutAndEverySelfServePlanChangeAreRefusedAndNothingChanges(): void
    {
        $this->started();

        foreach ([
            ['POST', '/billing/checkout', ['plan' => 'enterprise', 'interval' => 'month']],
            ['PUT', '/billing/scheduled-change', ['plan' => 'free']],
            ['POST', '/billing/yearly', null],
        ] as [$method, $path, $body]) {
            $refused = $this->as($this->owner, $method, $this->orgPath() . $path, $body);
            self::assertSame([409, ErrorCode::PlanChangeUnavailable->type()], [$this->statusCode(), $refused['type'] ?? null], $path);
        }

        $subscription = $this->subscription();
        self::assertSame([Plan::Enterprise, '2027-01-10T10:42:00+00:00', null], [$subscription->getPlan(), $subscription->getPeriodEnd()?->format(\DATE_ATOM), $subscription->getScheduledPlan()]);
    }

    #[Test]
    public function talkToUsOnATrialSendsTheTrialsEndOnceIn24Hours(): void
    {
        $this->started();

        $first = $this->as($this->owner, 'POST', $this->orgPath() . '/billing/enquiry', ['plan' => 'enterprise']);
        $second = $this->as($this->owner, 'POST', $this->orgPath() . '/billing/enquiry', ['plan' => 'enterprise']);

        self::assertSame([true, false], [$first['sent'] ?? null, $second['sent'] ?? null]);
        $bodies = $this->mailBodies('mail.plan_enquiry');
        self::assertCount(1, $bodies);
        self::assertStringContainsString('The organisation is on an Enterprise trial until 10 January 2027.', $bodies[0]);
    }

    #[Test]
    public function aTrialOverAProviderSubscriptionCancelledBackToFreeIsActive(): void
    {
        self::service(SubscriptionChanger::class)->changeStatus($this->subscription(), SubscriptionStatus::Cancelled, ChangedBy::system('paddle:canceled', 'Cancelled at Paddle.'));
        self::em()->flush();

        $this->started();

        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus());
        self::assertSame('active', $this->as($this->owner, 'GET', $this->orgPath() . '/billing/plan')['status'] ?? null);
    }

    private function started(): void
    {
        $this->as($this->staff, 'POST', $this->trialPath(), ['reason' => 'Pilot agreed with Julien.']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
    }

    /** @return array<string, mixed> */
    private function trialFact(): array
    {
        $card = $this->as($this->staff, 'GET', '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/billing/subscription');

        return Type\dict(Type\string(), Type\mixed())->coerce($card['trial'] ?? null);
    }

    private function runTrialsAt(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        $command = self::service(RunTrialsCommand::class);
        self::assertSame(0, $command(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())));
        self::em()->clear();
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return list<array{0: string, 1: string}>
     */
    private function violations(array $body): array
    {
        return Vec\map(
            Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($body['violations'] ?? null),
            static fn (array $violation): array => [$violation['propertyPath'], $violation['message']],
        );
    }

    /** @return list<array{0: string, 1: string}> */
    private function mails(string $type): array
    {
        return Vec\map(
            self::connection()->fetchAllAssociative('SELECT audience::text AS audience, payload::text AS payload FROM scheduled_notifications WHERE type = ? ORDER BY created_at, id', [$type]),
            static fn (array $row): array => [
                Type\shape(['conditions' => Type\shape(['address' => Type\string()], true)], true)->coerce(Json\decode(Type\string()->coerce($row['audience'])))['conditions']['address'],
                Type\string()->coerce(Type\dict(Type\string(), Type\mixed())->coerce(Json\decode(Type\string()->coerce($row['payload'])))['subject'] ?? null),
            ],
        );
    }

    /** @return list<array{0: string, 1: string, 2: string, 3: ?string}> each email still to go: to whom, its subject, when it is due, and when it is too late */
    private function waiting(string $type): array
    {
        return Vec\map(
            self::connection()->fetchAllAssociative(
                'SELECT s.audience::text AS audience, s.payload::text AS payload, d.due_at, d.send_by FROM scheduled_notifications s JOIN notification_deliveries d ON d.scheduled_notification_id = s.id WHERE s.type = ? AND d.status = ? ORDER BY s.created_at, s.id',
                [$type, NotificationDeliveryStatus::Pending->value],
            ),
            static fn (array $row): array => [
                Type\shape(['conditions' => Type\shape(['address' => Type\string()], true)], true)->coerce(Json\decode(Type\string()->coerce($row['audience'])))['conditions']['address'],
                Type\string()->coerce(Type\dict(Type\string(), Type\mixed())->coerce(Json\decode(Type\string()->coerce($row['payload'])))['subject'] ?? null),
                Type\string()->coerce($row['due_at']),
                Type\nullable(Type\string())->coerce($row['send_by']),
            ],
        );
    }

    /** @return list<string> */
    private function mailBodies(string $type): array
    {
        return Vec\map(
            Type\vec(Type\string())->coerce(self::connection()->fetchFirstColumn('SELECT payload::text FROM scheduled_notifications WHERE type = ? ORDER BY created_at, id', [$type])),
            static fn (string $payload): string => Type\string()->coerce(Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($payload))['body'] ?? null),
        );
    }

    private function trialPath(): string
    {
        return '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/trial';
    }

    private function orgPath(): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122();
    }

    private function subscription(): Subscription
    {
        self::em()->clear();

        return self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
    }

    /** @return array<string, mixed> */
    private function as(User $user, string $method, string $path, mixed $body = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $response = $this->client->getResponse();
        $raw = (string) $response->getContent();

        return '' === $raw || !Str\contains((string) $response->headers->get('Content-Type'), 'json') ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }

    private static function connection(): Connection
    {
        return self::em()->getConnection();
    }
}
