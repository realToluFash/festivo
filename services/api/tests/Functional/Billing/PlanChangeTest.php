<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\BillingInterval;
use App\Enum\CataloguePart;
use App\Enum\ErrorCode;
use App\Enum\EventType;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Enum\SubscriptionSource;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\CatalogueVersionRepository;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Iter;
use Psl\Json;
use Psl\Ref;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

/** sc-3935: an owner sees what changes before changing plan, and only the provider's word changes it. */
final class PlanChangeTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';
    /** @mago-expect lint:no-literal-password */
    private const string SECRET = 'test-paddle-webhook-secret';

    private User $owner;
    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2027-01-31T09:00:00Z'));
        $this->owner = $this->account('folake@ire.events');
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Events', 'GB', 'Europe/London');
        self::em()->flush();
    }

    #[Test]
    public function aVersionWithNoPriceFlagPublishesTheContractPlansListPriceAndOneWithTheFlagOffHidesIt(): void
    {
        $this->signIn($this->owner);

        self::assertSame(['talk', true], $this->enterpriseCard());

        $this->publish('price hidden', ['list_price_published' => false]);

        self::assertSame(['talk', false], $this->enterpriseCard());
    }

    #[Test]
    public function comparingInAnotherCountryChangesTheQuoteAndKeepsBillingActions(): void
    {
        $this->signIn($this->owner);
        $this->paddle(new MockResponse('', ['http_code' => 503]));

        foreach ([
            ['BR', true, 'USD', ['month' => 3400, 'year' => 34000]],
            ['RU', false, 'USD', null],
        ] as [$country, $sold, $currency, $basePrice]) {
            $this->client->request('GET', $this->path('plans?country=' . $country));
            self::assertResponseIsSuccessful();
            $comparison = Json\typed((string) $this->client->getResponse()->getContent(), Type\shape([
                'billingCountry' => Type\string(),
                'country' => Type\string(),
                'sold' => Type\bool(),
                'currency' => Type\string(),
                'plans' => Type\vec(Type\dict(Type\string(), Type\mixed())),
            ], true));
            self::assertSame(['GB', $country, $sold, $currency], [
                $comparison['billingCountry'], $comparison['country'], $comparison['sold'], $comparison['currency'],
            ]);
            self::assertSame(['solo', 'buy', $basePrice, $basePrice], [
                $comparison['plans'][1]['plan'], $comparison['plans'][1]['step'],
                $comparison['plans'][1]['basePrice'], $comparison['plans'][1]['price'],
            ]);
        }
    }

    #[Test]
    public function paidPlansGiveTheEventCeilingForPeopleAndSayItOfEventsAlreadyOverFree(): void
    {
        foreach (['Full' => 10_000, 'Over' => 101, 'At the limit' => 100] as $name => $people) {
            $event = new Event($this->organisation, $name, EventType::Wedding, new DateTimeImmutable('2027-04-01T12:00:00Z'), new DateTimeImmutable('2027-04-01T18:00:00Z'), 'GBP');
            self::em()->persist($event);
            self::em()->flush();
            self::em()->getConnection()->executeStatement(
                "INSERT INTO guests (id, event_id, full_name, name_key, position, created_at, updated_at, link_token, check_in_code) SELECT gen_random_uuid(), :event, 'Seeded ' || n, 'seeded ' || n, 0, NOW(), NOW(), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43), LEFT(MD5(RANDOM()::TEXT) || MD5(RANDOM()::TEXT), 43) FROM generate_series(1, :people) AS n",
                ['event' => $event->getId()->toRfc4122(), 'people' => $people],
            );
        }
        $this->signIn($this->owner);
        $this->paddle(new MockResponse('', ['http_code' => 503]));

        $this->client->request('GET', $this->path('plans'));

        self::assertResponseIsSuccessful();
        $plans = Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['plans' => Type\vec(Type\shape([
            'plan' => Type\string(),
            'limits' => Type\dict(Type\string(), Type\mixed()),
            'changes' => Type\nullable(Type\dict(Type\string(), Type\mixed())),
        ], true))], true))['plans'];
        $freed = ['events' => 2, 'allowed' => 100, 'most' => 10_000];
        self::assertSame(
            [['free', 100, null], ['solo', 10_000, $freed], ['agency', 10_000, $freed], ['enterprise', 10_000, $freed]],
            Vec\map($plans, static fn (array $plan): array => [$plan['plan'], $plan['limits']['peoplePerEvent'], $plan['changes']['peopleFreed'] ?? null]),
        );
        self::assertSame([null, null], [$plans[3]['limits']['liveEvents'], $plans[3]['limits']['teamSeats']]);
    }

    #[Test]
    public function onlyBillingManageComparesAsksOrChanges(): void
    {
        $this->signIn($this->member('admin@ire.events', SeededRole::Admin));

        foreach ([['GET', 'plans'], ['POST', 'enquiry'], ['POST', 'agency-preview'], ['POST', 'agency'], ['GET', 'yearly'], ['POST', 'yearly'], ['PUT', 'scheduled-change'], ['DELETE', 'scheduled-change']] as [$method, $path]) {
            $this->client->jsonRequest($method, $this->path($path), ['plan' => 'free']);
            self::assertResponseStatusCodeSame(403, $method . ' ' . $path);
        }
    }

    #[Test]
    public function talkToUsSendsOneRequestIn24Hours(): void
    {
        $this->signIn($this->owner);

        $first = $this->enquire();
        self::mockTime(new DateTimeImmutable('2027-02-01T08:59:00Z'));
        $this->signIn($this->owner);
        $repeat = $this->enquire();

        self::assertSame([true, false, $first['sentAt']], [$first['sent'], $repeat['sent'], $repeat['sentAt']]);
        self::assertSame(1, $this->enquiriesQueued());

        self::mockTime(new DateTimeImmutable('2027-02-01T09:01:00Z'));
        $this->signIn($this->owner);

        self::assertTrue($this->enquire()['sent']);
        self::assertSame(2, $this->enquiriesQueued());
    }

    #[Test]
    #[TestWith(['2027-12-31T00:00:00Z', 'The contract runs until 31 December 2027.'])]
    #[TestWith([null, 'The contract has no end date.'])]
    public function aContractNeverOpensComparePlansAndItsRequestCarriesItsEndDate(?string $endsAt, string $line): void
    {
        self::service(SubscriptionChanger::class)->changePlan($this->subscription(), Plan::Enterprise, SubscriptionSource::Invoice, ChangedBy::staff('Ada at Soirely', 'Signed'));
        $this->subscription()->changePeriod(null === $endsAt ? null : new DateTimeImmutable($endsAt));
        self::em()->flush();
        $this->signIn($this->owner);

        $this->client->request('GET', $this->path('plans'));
        self::assertSame([409, ErrorCode::PlanChangeUnavailable->type()], $this->refusal());
        $this->client->jsonRequest('PUT', $this->path('scheduled-change'), ['plan' => 'free']);
        self::assertSame([409, ErrorCode::PlanChangeUnavailable->type()], $this->refusal());

        self::assertTrue($this->enquire()['sent']);
        self::assertFalse($this->enquire()['sent']);
        self::assertStringContainsString($line, Type\string()->coerce(self::em()->getConnection()->fetchOne("SELECT payload::text FROM scheduled_notifications WHERE type = 'mail.plan_enquiry'")));
    }

    /** sc-121129: staff learn the asker's language, and the rest of the email stays in English. */
    #[Test]
    #[TestWith(['pt', 'es', 'Language: Portuguese (pt)', false])]
    #[TestWith([null, 'fr', 'Language: French (fr)', false])]
    #[TestWith(['es', 'fr', 'Language: Spanish (es)', true])]
    public function talkToUsTellsStaffTheLanguageToReplyIn(?string $stored, string $askedIn, string $line, bool $contract): void
    {
        if ($contract) {
            self::service(SubscriptionChanger::class)->changePlan($this->subscription(), Plan::Enterprise, SubscriptionSource::Invoice, ChangedBy::staff('Ada at Soirely', 'Signed'));
        }
        $this->owner->setLocale($stored);
        self::em()->flush();
        $this->signIn($this->owner);
        $this->client->setServerParameter('HTTP_ACCEPT_LANGUAGE', $askedIn);

        self::assertTrue($this->enquire()['sent']);

        $mail = Json\typed(
            Type\string()->coerce(self::em()->getConnection()->fetchOne("SELECT payload::text FROM scheduled_notifications WHERE type = 'mail.plan_enquiry'")),
            Type\shape(['subject' => Type\string(), 'body' => Type\string()], true),
        );
        self::assertSame('Ire Events asked to talk about its plan', $mail['subject']);
        self::assertSame([
            'Organisation: Ire Events (' . $this->organisation->getId()->toRfc4122() . ')',
            'Asked by: Folake, folake@ire.events',
            $line,
            'Plan asked about: Enterprise',
        ], Vec\take(Str\split($mail['body'], "\n\n"), 4));
        self::assertSame($contract, Str\contains($mail['body'], 'The contract'));
    }

    /**
     * sc-218501: staff read the added features the owner was shown, never one that is not built.
     *
     * @param list<string> $expected
     */
    #[Test]
    #[TestWith([Plan::Free, ['audit_log', 'email_domains', 'enquiries', 'margin']])]
    #[TestWith([Plan::Solo, ['audit_log', 'email_domains']])]
    #[TestWith([Plan::Agency, ['audit_log', 'email_domains']])]
    public function talkToUsListsTheAddedFeaturesTheOwnerSees(Plan $from, array $expected): void
    {
        if (Plan::Free !== $from) {
            self::service(SubscriptionChanger::class)->changePlan($this->subscription(), $from, SubscriptionSource::Manual, ChangedBy::staff('Ada at Soirely', 'For this test'));
            self::em()->flush();
        }
        $this->signIn($this->owner);

        self::assertTrue($this->enquire()['sent']);
        $this->assertPlanChangeAudit('organisation.plan_enquiry_sent', [$from->value, 'enterprise']);

        $adds = Vec\filter($this->enquiryLines(), static fn (string $line): bool => Str\starts_with($line, 'Adds'));
        self::assertCount(1, $adds);
        self::assertSame($expected, Vec\sort(Str\split(Str\strip_prefix($adds[0], 'Adds: '), ', ')));
    }

    #[Test]
    public function talkToUsHasNoAddsLineWhenEveryAddedFeatureIsHiddenFromBuyers(): void
    {
        $terms = $this->subscription()->getCatalogueVersion()->getTerms();
        $free = Type\shape(['features' => Type\vec(Type\string())], true)->coerce($terms['free']);
        $terms['enterprise'] = [
            ...Type\dict(Type\string(), Type\mixed())->coerce($terms['enterprise']),
            'features' => [...$free['features'], 'branding', 'api'],
        ];
        $version = self::service(CatalogueKeeper::class)->publish(CataloguePart::Plans, 'only hidden features added', $terms, 'For this test', 'Ada at Soirely');
        self::service(SubscriptionChanger::class)->moveToCatalogueVersion([$this->subscription()], $version, ChangedBy::staff('Ada at Soirely', 'For this test'));
        $this->signIn($this->owner);

        self::assertTrue($this->enquire()['sent']);

        $lines = $this->enquiryLines();
        self::assertContains('Plan asked about: Enterprise', $lines);
        self::assertSame([], Vec\filter($lines, static fn (string $line): bool => Str\starts_with($line, 'Adds')));
    }

    #[Test]
    public function aPlanAlreadyBilledNeverStartsASecondCheckout(): void
    {
        $this->paidMonthly();
        $sent = $this->paddle();
        $this->signIn($this->owner);

        $this->client->jsonRequest('POST', $this->path('checkout'), ['plan' => 'enterprise', 'interval' => 'month']);

        self::assertSame([409, ErrorCode::PlanChangeUnavailable->type()], $this->refusal());
        self::assertSame([], $sent->value);
    }

    #[Test]
    public function aDowngradeIsScheduledOnceThenUndoneAndOnlyOneChangeWaits(): void
    {
        $this->paidMonthly();
        $sent = $this->paddle(
            $this->held('active', ['action' => 'cancel', 'effective_at' => '2027-02-28T09:00:00Z']),
            ['data' => ['id' => 'sub_1']],
        );
        $this->signIn($this->owner);

        $this->client->jsonRequest('PUT', $this->path('scheduled-change'), ['plan' => 'free']);
        self::assertResponseStatusCodeSame(204);
        self::assertSame(['plan' => 'free', 'at' => '2027-02-28T09:00:00+00:00'], $this->card()['scheduled']);
        self::assertSame('enterprise', $this->card()['plan']);

        foreach ([['PUT', 'scheduled-change'], ['POST', 'yearly']] as [$method, $path]) {
            $this->client->jsonRequest($method, $this->path($path), ['plan' => 'free']);
            self::assertSame([409, ErrorCode::PlanChangeUnavailable->type()], $this->refusal(), $path);
        }

        $this->client->request('DELETE', $this->path('scheduled-change'));
        self::assertResponseStatusCodeSame(204);
        self::assertNull($this->card()['scheduled']);
        self::assertSame(['POST /subscriptions/sub_1/cancel', 'PATCH /subscriptions/sub_1'], Vec\map($sent->value, static fn (array $call): string => $call[0]));
        self::assertSame(
            [[null, 'free'], ['free', null]],
            self::em()->getConnection()->fetchAllNumeric("SELECT from_value, to_value FROM subscription_changes WHERE kind = 'scheduled_plan' AND actor_id = :owner ORDER BY id", ['owner' => $this->owner->getId()->toRfc4122()]),
        );
    }

    #[Test]
    #[TestWith(['month', '2027-02-28T09:00:00Z', '2027-03-28T09:00:00Z'])]
    #[TestWith(['year', '2028-01-31T09:00:00Z', '2029-01-31T09:00:00Z'])]
    public function freeCancellationWaitsUntilRenewalFinishes(string $interval, string $end, string $next): void
    {
        $start = '2027-01-31T09:00:00Z';
        $this->deliver('evt_agency', 'subscription.created', $start, 'active', $start, $end, $interval, 'agency');
        $sent = $this->paddle(['data' => [
            'id' => 'sub_1',
            'status' => 'active',
            'custom_data' => ['plan' => 'agency'],
            'current_billing_period' => ['starts_at' => $end, 'ends_at' => $next],
            'billing_cycle' => ['interval' => $interval],
            'scheduled_change' => ['action' => 'cancel', 'effective_at' => $next],
        ]]);

        $renewal = new DateTimeImmutable($end);
        foreach ([$renewal->modify('-30 minutes'), $renewal->modify('+1 second')] as $at) {
            self::mockTime($at);
            $this->signIn($this->owner);
            $this->client->jsonRequest('PUT', $this->path('scheduled-change'), ['plan' => 'free']);

            self::assertSame([409, ErrorCode::PlanRenewing->type()], $this->refusal());
            self::assertNull($this->card()['scheduled']);
            self::assertSame([], $sent->value);
        }

        $this->deliver('evt_renewed', 'subscription.updated', $end, 'active', $end, $next, $interval, 'agency');
        $this->signIn($this->owner);
        $this->client->jsonRequest('PUT', $this->path('scheduled-change'), ['plan' => 'free']);

        self::assertResponseStatusCodeSame(204);
        self::assertSame(['plan' => 'free', 'at' => new DateTimeImmutable($next)->format(\DATE_ATOM)], $this->card()['scheduled']);
        self::assertSame([['POST /subscriptions/sub_1/cancel', ['effective_from' => 'next_billing_period']]], $sent->value);
    }

    #[Test]
    #[TestWith(['month', '2027-02-28T09:00:00Z'])]
    #[TestWith(['year', '2028-01-31T09:00:00Z'])]
    public function paddleRenewalLockRefusesFreeCancellationBeforeTheLocalCutoff(string $interval, string $end): void
    {
        $start = '2027-01-31T09:00:00Z';
        $this->deliver('evt_solo', 'subscription.created', $start, 'active', $start, $end, $interval, 'solo');
        $sent = $this->paddle(new MockResponse(Json\encode([
            'error' => [
                'type' => 'request_error',
                'code' => 'subscription_locked_renewal',
                'detail' => 'Unable to update subscription within 30 minutes of renewal.',
            ],
        ]), ['http_code' => 409]));
        self::mockTime(new DateTimeImmutable($end)->modify('-1801 seconds'));
        $this->signIn($this->owner);

        $this->client->jsonRequest('PUT', $this->path('scheduled-change'), ['plan' => 'free']);

        self::assertSame([409, ErrorCode::PlanRenewing->type()], $this->refusal());
        self::assertSame([['POST /subscriptions/sub_1/cancel', ['effective_from' => 'next_billing_period']]], $sent->value);
        $card = $this->card();
        self::assertSame(['solo', null], [$card['plan'], $card['scheduled']]);
    }

    #[Test]
    public function atThePeriodsEndTheScheduledCancellationMovesToFreeAndDeletesNothing(): void
    {
        $this->paidMonthly();

        foreach (['Gala', 'Board dinner', 'Launch'] as $name) {
            $event = new Event($this->organisation, $name, EventType::Wedding, new DateTimeImmutable('2027-04-01T12:00:00Z'), new DateTimeImmutable('2027-04-01T18:00:00Z'), 'GBP');
            $event->makeLive(Clock\now());
            self::em()->persist($event);
        }

        self::em()->flush();

        self::mockTime(new DateTimeImmutable('2027-02-28T09:00:05Z'));
        $this->deliver('evt_cancelled', 'subscription.canceled', '2027-02-28T09:00:00Z', 'canceled', null, null);
        $this->signIn($this->owner);

        $card = $this->card();
        self::assertSame(['free', null, null, null, false], [$card['plan'], $card['interval'], $card['periodEnd'], $card['scheduled'], $card['selfServe']]);
        self::assertSame(3, self::em()->getConnection()->fetchOne('SELECT count(*) FROM events WHERE deleted_at IS NULL'));
        self::assertSame(1, self::em()->getConnection()->fetchOne("SELECT count(*) FROM audit_entries WHERE action = 'organisation.plan_changed' AND actor_label = 'evt_cancelled'"));
    }

    #[Test]
    public function switchToYearlyChargesTheSavedMethodAndTheWebhookStartsTheNewPeriod(): void
    {
        $this->paidMonthly();
        $sent = $this->paddle(['data' => ['id' => 'sub_1']]);
        $this->signIn($this->owner);

        $this->client->request('POST', $this->path('yearly'));
        self::assertResponseStatusCodeSame(204);
        self::assertSame('month', $this->card()['interval']);
        self::assertSame('PATCH /subscriptions/sub_1', $sent->value[0][0]);
        self::assertSame(
            ['prorated_immediately', 'prevent_change'],
            Vec\values(Type\shape(['proration_billing_mode' => Type\string(), 'on_payment_failure' => Type\string()], false)->coerce(Type\dict(Type\string(), Type\mixed())->coerce($sent->value[0][1]))),
        );

        self::mockTime(new DateTimeImmutable('2027-02-10T09:00:05Z'));
        $this->deliver('evt_yearly', 'subscription.updated', '2027-02-10T09:00:00Z', 'active', '2027-02-10T09:00:00Z', '2028-02-10T09:00:00Z', 'year');

        self::assertSame([BillingInterval::Year, '2027-02-10T09:00:00+00:00'], [$this->subscription()->getBillingInterval(), $this->subscription()->getPeriodStart()->format(\DATE_ATOM)]);
    }

    #[Test]
    public function aChangeBilledOnTheCurrentCycleKeepsThePeriodStart(): void
    {
        $this->paidMonthly();

        self::mockTime(new DateTimeImmutable('2027-02-10T09:00:05Z'));
        $this->deliver('evt_updated', 'subscription.updated', '2027-02-10T09:00:00Z', 'active', '2027-02-05T09:00:00Z', '2027-02-28T09:00:00Z', 'month');

        self::assertSame('2027-01-31T09:00:00+00:00', $this->subscription()->getPeriodStart()->format(\DATE_ATOM));
    }

    #[Test]
    public function aRefusedChargeLeavesThePlanMonthlyWithNothingCharged(): void
    {
        $this->paidMonthly();
        $this->paddle(new MockResponse(Json\encode(['error' => ['code' => 'subscription_payment_declined']]), ['http_code' => 400]));
        $this->signIn($this->owner);

        $this->client->request('POST', $this->path('yearly'));

        self::assertSame([409, ErrorCode::PaymentRefused->type()], $this->refusal());
        self::assertSame('month', $this->card()['interval']);
    }

    #[Test]
    #[TestWith(['month', '2027-02-28T09:00:00Z'])]
    #[TestWith(['year', '2028-01-31T09:00:00Z'])]
    public function upgradeConfirmationRefreshesTheQuoteWithoutCharging(string $interval, string $end): void
    {
        $start = '2027-01-31T09:00:00Z';
        $this->deliver('evt_solo', 'subscription.created', $start, 'active', $start, $end, $interval, 'solo');
        $preview = [
            'data' => [
                'immediate_transaction' => ['details' => ['totals' => ['grand_total' => '4800', 'tax' => '800']]],
                'next_transaction' => ['details' => ['totals' => ['grand_total' => '9900', 'tax' => '1650']]],
            ],
        ];
        $sent = $this->paddle($preview, $preview, $preview);
        $this->signIn($this->owner);

        $this->client->jsonRequest('POST', $this->path('agency-preview'), ['interval' => $interval]);
        self::assertResponseStatusCodeSame(200);
        $quote = [
            'due' => 4800,
            'dueBeforeTax' => 4000,
            'next' => 9900,
            'nextBeforeTax' => 8250,
            'currency' => 'GBP',
            'nextPaymentAt' => new DateTimeImmutable($end)->format(\DATE_ATOM),
        ];
        self::assertSame($quote, Json\decode((string) $this->client->getResponse()->getContent()));

        $this->client->jsonRequest('POST', $this->path('agency'), [...$quote, 'interval' => $interval, 'due' => 4700]);
        self::assertResponseStatusCodeSame(200);
        self::assertSame(['status' => 'changed', 'preview' => $quote], Json\decode((string) $this->client->getResponse()->getContent()));

        $this->client->jsonRequest('POST', $this->path('agency'), [...$quote, 'interval' => $interval]);
        self::assertResponseStatusCodeSame(200);
        self::assertSame(['status' => 'unavailable', 'preview' => $quote], Json\decode((string) $this->client->getResponse()->getContent()));
        self::assertSame('solo', $this->card()['plan']);
        self::assertSame(
            ['PATCH /subscriptions/sub_1/preview', 'PATCH /subscriptions/sub_1/preview', 'PATCH /subscriptions/sub_1/preview'],
            Vec\map($sent->value, static fn (array $call): string => $call[0]),
        );
    }

    #[Test]
    public function changingTheIntervalCannotPreviewAnUpgrade(): void
    {
        $this->deliver('evt_solo', 'subscription.created', '2027-01-31T09:00:00Z', 'active', '2027-01-31T09:00:00Z', '2027-02-28T09:00:00Z', 'month', 'solo');
        $sent = $this->paddle();
        $this->signIn($this->owner);

        $this->client->jsonRequest('POST', $this->path('agency-preview'), ['interval' => 'year']);

        self::assertSame([409, ErrorCode::PlanChangeUnavailable->type()], $this->refusal());
        self::assertSame([], $sent->value);
    }

    #[Test]
    #[TestWith(['POST', 'agency-preview', 'solo', 'month', '2027-02-28T09:00:00Z'])]
    #[TestWith(['POST', 'agency', 'solo', 'month', '2027-02-28T09:00:00Z'])]
    #[TestWith(['PUT', 'scheduled-change', 'agency', 'month', '2027-02-28T09:00:00Z'])]
    #[TestWith(['POST', 'agency-preview', 'solo', 'year', '2028-01-31T09:00:00Z'])]
    #[TestWith(['POST', 'agency', 'solo', 'year', '2028-01-31T09:00:00Z'])]
    #[TestWith(['PUT', 'scheduled-change', 'agency', 'year', '2028-01-31T09:00:00Z'])]
    public function paidMovesAreRefusedExactlyAtTheRenewalCutoff(string $method, string $route, string $plan, string $interval, string $end): void
    {
        $start = '2027-01-31T09:00:00Z';
        $this->deliver('evt_paid', 'subscription.created', $start, 'active', $start, $end, $interval, $plan);
        $sent = $this->paddle();
        self::mockTime(new DateTimeImmutable($end)->modify('-30 minutes'));
        $this->signIn($this->owner);

        $body = match ($route) {
            'agency-preview' => ['interval' => $interval],
            'agency' => [
                'interval' => $interval,
                'due' => 4800,
                'dueBeforeTax' => 4000,
                'next' => 9900,
                'nextBeforeTax' => 8250,
                'currency' => 'GBP',
                'nextPaymentAt' => new DateTimeImmutable($end)->format(\DATE_ATOM),
            ],
            default => ['plan' => 'solo', 'interval' => $interval],
        };
        $this->client->jsonRequest($method, $this->path($route), $body);

        self::assertSame([409, ErrorCode::PlanRenewing->type()], $this->refusal());
        self::assertSame([], $sent->value);
        $card = $this->card();
        self::assertSame([$plan, null, $interval], [$card['plan'], $card['scheduled'], $card['interval']]);
    }

    #[Test]
    public function paddleRenewalLockRefusesASoloDowngradeBeforeTheLocalCutoff(): void
    {
        $start = '2027-01-31T09:00:00Z';
        $end = '2027-02-28T09:00:00Z';
        $this->deliver('evt_agency', 'subscription.created', $start, 'active', $start, $end, 'month', 'agency');
        $sent = $this->paddle(new MockResponse(Json\encode([
            'error' => ['code' => 'subscription_locked_renewal'],
        ]), ['http_code' => 409]));
        self::mockTime(new DateTimeImmutable($end)->modify('-1801 seconds'));
        $this->signIn($this->owner);

        $this->client->jsonRequest('PUT', $this->path('scheduled-change'), ['plan' => 'solo', 'interval' => 'month']);

        self::assertSame([409, ErrorCode::PlanRenewing->type()], $this->refusal());
        self::assertSame(['PATCH /subscriptions/sub_1'], Vec\map($sent->value, static fn (array $call): string => $call[0]));
        $card = $this->card();
        self::assertSame(['agency', null], [$card['plan'], $card['scheduled']]);
    }

    #[Test]
    public function changingTheIntervalCannotScheduleADowngrade(): void
    {
        $start = '2027-01-31T09:00:00Z';
        $this->deliver('evt_agency', 'subscription.created', $start, 'active', $start, '2027-02-28T09:00:00Z', 'month', 'agency');
        $sent = $this->paddle();
        $this->signIn($this->owner);

        $this->client->jsonRequest('PUT', $this->path('scheduled-change'), ['plan' => 'solo', 'interval' => 'year']);

        self::assertSame([409, ErrorCode::PlanChangeUnavailable->type()], $this->refusal());
        self::assertSame([], $sent->value);
        $card = $this->card();
        self::assertSame(['agency', null, 'month'], [$card['plan'], $card['scheduled'], $card['interval']]);
    }

    #[Test]
    #[TestWith(['month', '2027-02-28T09:00:00Z', '2027-03-28T09:00:00Z'])]
    #[TestWith(['year', '2028-01-31T09:00:00Z', '2029-01-31T09:00:00Z'])]
    public function agencyMovesToSoloAtRenewalAndCannotBeKeptAtTheCutoff(string $interval, string $end, string $next): void
    {
        $start = '2027-01-31T09:00:00Z';
        $this->deliver('evt_agency', 'subscription.created', $start, 'active', $start, $end, $interval, 'agency');
        $held = [
            'id' => 'sub_1',
            'status' => 'active',
            'custom_data' => ['plan' => 'agency', 'solo_at' => $end],
            'current_billing_period' => ['starts_at' => $start, 'ends_at' => $end],
            'billing_cycle' => ['interval' => $interval],
        ];
        $sent = $this->paddle(['data' => $held]);
        $this->signIn($this->owner);

        $this->client->jsonRequest('PUT', $this->path('scheduled-change'), ['plan' => 'solo', 'interval' => $interval]);
        self::assertResponseStatusCodeSame(204);
        $card = $this->card();
        self::assertSame('agency', $card['plan']);
        self::assertSame(['plan' => 'solo', 'at' => new DateTimeImmutable($end)->format(\DATE_ATOM)], $card['scheduled']);
        $change = Type\shape([
            'proration_billing_mode' => Type\string(),
            'items' => Type\vec(Type\shape(['price' => Type\shape(['description' => Type\string()], true)], true)),
        ], true)->coerce($sent->value[0][1]);
        self::assertSame('do_not_bill', $change['proration_billing_mode']);
        self::assertSame('solo ' . $interval, $change['items'][0]['price']['description']);

        self::mockTime(new DateTimeImmutable($start)->modify('+1 second'));
        $this->deliver('evt_solo_scheduled', 'subscription.updated', Clock\now()->format(\DATE_ATOM), 'active', $start, $end, $interval, 'agency', $end);
        $this->assertPlanChangeAudit('organisation.plan_change_scheduled', ['agency', 'solo']);
        $this->assertScheduledPlanHistory([[null, 'solo']]);

        self::mockTime(new DateTimeImmutable($end)->modify('-30 minutes'));
        $this->signIn($this->owner);
        $this->client->request('DELETE', $this->path('scheduled-change') . '?plan=solo');
        self::assertSame([409, ErrorCode::PlanRenewing->type()], $this->refusal());
        self::assertCount(1, $sent->value);

        self::mockTime(new DateTimeImmutable($end));
        $this->deliver('evt_renewed', 'subscription.updated', $end, 'active', $end, $next, $interval, 'agency', $end);
        $this->signIn($this->owner);
        $renewed = $this->card();
        self::assertSame(['solo', null, $interval], [$renewed['plan'], $renewed['scheduled'], $renewed['interval']]);
        self::assertTrue($renewed['movedFromAgency']);

        $this->client->request('DELETE', $this->path('scheduled-change') . '?plan=solo');
        self::assertSame([409, ErrorCode::PlanRenewing->type()], $this->refusal());
        self::assertCount(1, $sent->value);
    }

    #[Test]
    #[TestWith([''])]
    #[TestWith(['?plan=free'])]
    public function aStaleKeepRequestForFreeCannotUndoAMoveToSolo(string $query): void
    {
        $start = '2027-01-31T09:00:00Z';
        $end = '2027-02-28T09:00:00Z';
        $this->deliver('evt_solo_held', 'subscription.updated', $start, 'active', $start, $end, 'month', 'agency', $end);
        $sent = $this->paddle();
        $this->signIn($this->owner);

        $this->client->request('DELETE', $this->path('scheduled-change') . $query);

        self::assertSame([409, ErrorCode::PlanChangeUnavailable->type()], $this->refusal());
        self::assertSame(['plan' => 'solo', 'at' => '2027-02-28T09:00:00+00:00'], $this->card()['scheduled']);
        self::assertSame([], $sent->value);
    }

    #[Test]
    public function keepingAgencyClearsTheScheduleAndRenewsAtTheAgencyPrice(): void
    {
        $start = '2027-01-31T09:00:00Z';
        $end = '2027-02-28T09:00:00Z';
        $this->deliver('evt_solo_held', 'subscription.updated', $start, 'active', $start, $end, 'month', 'agency', $end);
        $sent = $this->paddle(['data' => [
            'id' => 'sub_1',
            'status' => 'active',
            'custom_data' => ['plan' => 'agency', 'solo_at' => null],
            'current_billing_period' => ['starts_at' => $start, 'ends_at' => $end],
            'billing_cycle' => ['interval' => 'month'],
        ]]);
        $this->signIn($this->owner);
        $price = Type\shape(['amount' => Type\int(), 'currency' => Type\string()], true)->coerce($this->card()['price']);

        self::mockTime(new DateTimeImmutable($end)->modify('-1801 seconds'));
        $this->signIn($this->owner);
        $this->client->request('DELETE', $this->path('scheduled-change?plan=solo'));

        self::assertResponseStatusCodeSame(204);
        self::assertNull($this->card()['scheduled']);
        self::assertCount(1, $sent->value);
        self::assertSame('PATCH /subscriptions/sub_1', $sent->value[0][0]);
        $change = Type\dict(Type\string(), Type\mixed())->coerce($sent->value[0][1]);
        self::assertSame('do_not_bill', $change['proration_billing_mode']);
        self::assertSame([
            'organisation_id' => $this->organisation->getId()->toRfc4122(),
            'plan' => 'agency',
            'solo_at' => null,
        ], $change['custom_data']);
        $items = Type\vec(Type\shape(['price' => Type\dict(Type\string(), Type\mixed())], true))->coerce($change['items']);
        self::assertCount(1, $items);
        self::assertSame('agency month', $items[0]['price']['description']);
        self::assertSame(['amount' => (string) $price['amount'], 'currency_code' => $price['currency']], $items[0]['price']['unit_price']);

        self::mockTime(new DateTimeImmutable($end)->modify('-30 minutes'));
        $this->deliver('evt_agency_kept', 'subscription.updated', Clock\now()->format(\DATE_ATOM), 'active', $start, $end, 'month', 'agency');
        $this->assertPlanChangeAudit('organisation.plan_change_undone', ['solo', 'agency']);
        $this->assertScheduledPlanHistory([[null, 'solo'], ['solo', null]]);

        self::mockTime(new DateTimeImmutable($end));
        $this->deliver('evt_agency_renewed', 'subscription.updated', $end, 'active', $end, '2027-03-28T09:00:00Z', 'month', 'agency');
        $this->signIn($this->owner);
        $renewed = $this->card();
        self::assertSame(['agency', 'active', null, 'month', $price], [
            $renewed['plan'], $renewed['status'], $renewed['scheduled'], $renewed['interval'], $renewed['price'],
        ]);
    }

    #[Test]
    public function aFailedRenewalMovesToSoloAndMarksTheSubscriptionPastDue(): void
    {
        $start = '2027-01-31T09:00:00Z';
        $end = '2027-02-28T09:00:00Z';
        $this->deliver('evt_solo_held', 'subscription.updated', $start, 'active', $start, $end, 'month', 'agency', $end);

        self::mockTime(new DateTimeImmutable($end));
        $this->deliver('evt_renewal_failed', 'subscription.past_due', $end, 'past_due', $start, $end, 'month', 'agency', $end);
        $this->signIn($this->owner);

        $card = $this->card();
        self::assertSame(['solo', 'past_due', null], [$card['plan'], $card['status'], $card['scheduled']]);
    }

    /** @param array{string, string} $plans */
    private function assertPlanChangeAudit(string $action, array $plans): void
    {
        $entries = self::em()->getRepository(AuditEntry::class)->findBy([
            'action' => $action,
            'subjectId' => $this->organisation->getId(),
        ]);
        self::assertCount(1, $entries);
        self::assertSame($this->owner->getId()->toRfc4122(), $entries[0]->getActorId()?->toRfc4122());
        self::assertSame(['plan' => $plans], $entries[0]->getChanges());
    }

    /** @param list<array{?string, ?string}> $changes */
    private function assertScheduledPlanHistory(array $changes): void
    {
        self::assertSame($changes, self::em()->getConnection()->fetchAllNumeric(
            "SELECT from_value, to_value FROM subscription_changes WHERE kind = 'scheduled_plan' AND subscription_id = :subscription ORDER BY occurred_at, id",
            ['subscription' => $this->subscription()->getId()->toRfc4122()],
        ));
    }

    /** @return array{0: mixed, 1: mixed} */
    private function enterpriseCard(): array
    {
        $this->client->request('GET', $this->path('plans'));
        self::assertResponseIsSuccessful();
        $plans = Type\shape(['plans' => Type\vec(Type\shape(['plan' => Type\string(), 'step' => Type\string(), 'listPricePublished' => Type\bool()], true))], true)
            ->coerce(Json\decode((string) $this->client->getResponse()->getContent()))['plans'];

        $enterprise = Iter\search($plans, static fn (array $plan): bool => Plan::Enterprise->value === $plan['plan'])
            ?? self::fail('Enterprise is missing from Compare plans.');

        return [$enterprise['step'], $enterprise['listPricePublished']];
    }

    /** @return array{sent: bool, sentAt: string} */
    private function enquire(): array
    {
        $this->client->jsonRequest('POST', $this->path('enquiry'), ['plan' => 'enterprise']);
        self::assertResponseIsSuccessful();

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['sent' => Type\bool(), 'sentAt' => Type\string()]));
    }

    /** @return list<string> */
    private function enquiryLines(): array
    {
        $mail = Json\typed(
            Type\string()->coerce(self::em()->getConnection()->fetchOne("SELECT payload::text FROM scheduled_notifications WHERE type = 'mail.plan_enquiry'")),
            Type\shape(['body' => Type\string()], true),
        );

        return Str\split($mail['body'], "\n\n");
    }

    private function enquiriesQueued(): mixed
    {
        return self::em()->getConnection()->fetchOne("SELECT count(*) FROM notification_deliveries WHERE type = 'mail.plan_enquiry'");
    }

    /** @param array<string, mixed> $enterprise */
    private function publish(string $name, array $enterprise): void
    {
        $terms = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, '2026-10-19')?->getTerms() ?? self::fail('The first version is missing.');
        $terms['enterprise'] = [...Type\dict(Type\string(), Type\mixed())->coerce($terms['enterprise']), ...$enterprise];
        self::service(CatalogueKeeper::class)->publish(CataloguePart::Plans, $name, $terms, 'For this test', 'Ada at Soirely');
    }

    /** The test catalogue's self-serve Enterprise, paid monthly through Paddle. */
    private function paidMonthly(): void
    {
        $this->publish('self-serve enterprise', ['sales' => 'self_serve']);
        $version = self::service(CatalogueVersionRepository::class)->findOneByName(CataloguePart::Plans, 'self-serve enterprise') ?? self::fail('Not published.');
        self::service(SubscriptionChanger::class)->moveToCatalogueVersion([$this->subscription()], $version, ChangedBy::staff('Ada at Soirely', 'For this test'));
        $this->deliver('evt_created', 'subscription.created', '2027-01-31T09:00:00Z', 'active', '2027-01-31T09:00:00Z', '2027-02-28T09:00:00Z', 'month');
    }

    private function deliver(string $id, string $type, string $occurredAt, string $status, ?string $startsAt, ?string $endsAt, ?string $interval = null, string $plan = 'enterprise', ?string $soloAt = null): void
    {
        $body = Json\encode([
            'event_id' => $id,
            'event_type' => $type,
            'occurred_at' => $occurredAt,
            'data' => [
                'id' => 'sub_1',
                'status' => $status,
                'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => $plan, 'solo_at' => $soloAt],
                'current_billing_period' => null === $startsAt ? null : ['starts_at' => $startsAt, 'ends_at' => $endsAt],
                ...(null === $interval ? [] : ['billing_cycle' => ['interval' => $interval, 'frequency' => 1]]),
            ],
        ]);
        $at = Clock\now()->getTimestamp();
        $this->client->request('POST', '/api/webhooks/paddle', server: ['HTTP_PADDLE_SIGNATURE' => 'ts=' . $at . ';h1=' . \hash_hmac('sha256', $at . ':' . $body, self::SECRET)], content: $body);

        self::assertResponseStatusCodeSame(200);
        self::em()->clear();
        $this->organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('The organisation is gone.');
        $this->owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('The owner is gone.');
    }

    /**
     * @param array<string, string> $scheduled
     *
     * @return array<string, mixed>
     */
    private function held(string $status, array $scheduled): array
    {
        return ['data' => [
            'id' => 'sub_1',
            'status' => $status,
            'custom_data' => ['plan' => 'enterprise'],
            'current_billing_period' => ['starts_at' => '2027-01-31T09:00:00Z', 'ends_at' => '2027-02-28T09:00:00Z'],
            'scheduled_change' => $scheduled,
        ]];
    }

    /** @return Ref<list<array{0: string, 1: mixed}>> each call Paddle was sent, with its body */
    private function paddle(array|MockResponse ...$answers): Ref
    {
        /** @var Ref<list<array{0: string, 1: mixed}>> $sent */
        $sent = new Ref([]);
        $queue = Vec\values($answers);
        $http = new MockHttpClient(static function (string $method, string $url, array $options) use ($sent, &$queue): MockResponse {
            $body = Type\optional(Type\string())->coerce($options['body'] ?? '');
            $sent->value[] = [$method . ' ' . Str\strip_prefix($url, 'https://paddle.test'), '' === $body ? null : Json\decode($body)];
            $answer = \array_shift($queue) ?? self::fail('Paddle was asked once more than expected.');

            return $answer instanceof MockResponse ? $answer : new MockResponse(Json\encode($answer));
        });

        $this->client->disableReboot();
        self::getContainer()->set(PaddleApi::class, new PaddleApi($http, self::em(), self::service(PaddleSubscriptions::class), self::service(PaddleInvoices::class), self::service(ClockInterface::class), 'https://paddle.test', 'test-key'));

        return $sent;
    }

    /** @return array<string, mixed> */
    private function card(): array
    {
        $this->client->request('GET', $this->path('plan'));
        self::assertResponseIsSuccessful();

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    /** @return array{0: int, 1: ?string} */
    private function refusal(): array
    {
        $response = $this->client->getResponse();

        return [$response->getStatusCode(), Json\typed((string) $response->getContent(), Type\shape(['type' => Type\nullable(Type\string())], true))['type']];
    }

    private function path(string $path): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/billing/' . $path;
    }

    private function subscription(): Subscription
    {
        return self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
    }

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Folake', self::PASSWORD)->user;
        self::em()->flush();

        return $user;
    }

    private function member(string $address, SeededRole $as): User
    {
        $user = $this->account($address);
        self::onboard($user, withOrganisation: false);
        $role = Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation->getId(), 'seededAs' => $as]));
        self::service(MembershipMachine::class)->join($this->organisation, $user, $role, MembershipStatus::Active, MembershipChannel::Invitation, $user);
        self::em()->flush();

        return $user;
    }

    private function signIn(User $user): void
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($user));
    }
}
