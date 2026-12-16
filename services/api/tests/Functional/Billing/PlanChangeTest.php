<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Catalogue\CatalogueKeeper;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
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
    public function onlyBillingManageComparesAsksOrChanges(): void
    {
        $this->signIn($this->member('admin@ire.events', SeededRole::Admin));

        foreach ([['GET', 'plans'], ['POST', 'enquiry'], ['GET', 'yearly'], ['POST', 'yearly'], ['PUT', 'scheduled-change'], ['DELETE', 'scheduled-change']] as [$method, $path]) {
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

    private function deliver(string $id, string $type, string $occurredAt, string $status, ?string $startsAt, ?string $endsAt, ?string $interval = null): void
    {
        $body = Json\encode([
            'event_id' => $id,
            'event_type' => $type,
            'occurred_at' => $occurredAt,
            'data' => [
                'id' => 'sub_1',
                'status' => $status,
                'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => 'enterprise'],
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
