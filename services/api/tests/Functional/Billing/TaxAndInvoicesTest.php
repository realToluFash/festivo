<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Tax\CountryTable;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Monolog\Handler\TestHandler;
use Monolog\Level;
use Monolog\Logger;
use Monolog\LogRecord;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Uid\Uuid;

/** sc-3940: one tax ID, checked by the provider before it is saved; the provider's invoices under four statuses; and prices and plans by the buyer's country. */
final class TaxAndInvoicesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';
    /** @mago-expect lint:no-literal-password */
    private const string SECRET = 'test-paddle-webhook-secret';

    private User $owner;
    private Organisation $organisation;
    /** @var array<string, MockResponse> Paddle's answer to `METHOD /path`, where the default below is not the one wanted */
    private array $answers = [];

    /** @var list<string> each `METHOD /path` Paddle was asked, in order */
    private array $asked = [];

    /** @var array<string, int> the seconds Paddle takes over `METHOD /path` */
    private array $slow = [];

    /** @var array<string, float> the longest each `METHOD /path` was last allowed */
    private array $allowed = [];

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2027-01-31T09:00:00Z'));
        $this->client->disableReboot();
        self::getContainer()->set(CountryTable::class, new CountryTable(\dirname(__DIR__, 2) . '/Fixtures/billing/countries.yaml'));
        self::getContainer()->set(PaddleApi::class, new PaddleApi(
            new MockHttpClient($this->paddle(...)),
            self::em(),
            self::service(PaddleSubscriptions::class),
            self::service(PaddleInvoices::class),
            self::service(ClockInterface::class),
            'https://paddle.test',
            'test-key',
        ));
        $this->owner = $this->account('folake@ire.events');
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = $this->found('AU');
    }

    #[Test]
    public function noTaxIdReadsNoneAndListsTheCountriesThatOfferOneWithTheAccountsOwn(): void
    {
        $this->signIn($this->owner);

        self::assertSame([
            'taxId' => null,
            'accountCountryCode' => 'AU',
            'countries' => [
                ['code' => 'AU', 'taxName' => 'gst'],
                ['code' => 'FR', 'taxName' => 'vat'],
                ['code' => 'GB', 'taxName' => 'vat'],
            ],
        ], $this->read('/tax-id'));
    }

    #[Test]
    public function anAcceptedTaxIdIsSavedWithItsCountryAndTheProvidersRecord(): void
    {
        $this->signIn($this->owner);
        $this->client->jsonRequest('PUT', $this->path('/tax-id'), ['countryCode' => 'AU', 'number' => ' 51 824 753 556 ']);

        self::assertResponseIsSuccessful();
        self::assertContains('POST /customers/ctm_1/businesses', $this->asked);
        self::assertContains('POST /customers/ctm_1/addresses', $this->asked, 'an address in the country the number is for');
        self::assertSame(['number' => '51 824 753 556', 'countryCode' => 'AU', 'taxName' => 'gst'], $this->read('/tax-id')['taxId']);
        self::assertSame('biz_01', $this->subscription()->getBillingAccount()->getProviderTaxRef());

        $this->client->jsonRequest('PUT', $this->path('/tax-id'), ['countryCode' => 'GB', 'number' => 'GB123456789']);
        self::assertSame([409, ErrorCode::Conflict->type()], $this->refusal(), 'one tax ID at most: a change is Remove, then Add');
    }

    #[Test]
    public function aRejectedNumberAndOneThatCouldNotBeCheckedAreNotSaved(): void
    {
        $this->signIn($this->owner);

        $this->answers['POST /customers/ctm_1/businesses'] = self::refused(400, ['code' => 'invalid_field', 'errors' => [['field' => 'tax_identifier', 'message' => 'not valid']]]);
        $this->client->jsonRequest('PUT', $this->path('/tax-id'), ['countryCode' => 'AU', 'number' => '51 824 753 557']);
        self::assertSame([422, ErrorCode::ValidationFailed->type()], $this->refusal());
        self::assertSame('tax_id_rejected', $this->violation('number'));

        $this->answers['POST /customers/ctm_1/businesses'] = self::refused(503);
        $this->client->jsonRequest('PUT', $this->path('/tax-id'), ['countryCode' => 'AU', 'number' => '51 824 753 556']);
        self::assertSame([503, ErrorCode::ServiceUnavailable->type(), 'tax_id_unchecked'], $this->unavailable());

        $this->answers['POST /customers/ctm_1/businesses'] = new MockResponse('', ['error' => 'no answer in 10 seconds']);
        $this->client->jsonRequest('PUT', $this->path('/tax-id'), ['countryCode' => 'AU', 'number' => '51 824 753 556']);
        self::assertSame([503, ErrorCode::ServiceUnavailable->type(), 'tax_id_unchecked'], $this->unavailable(), 'no answer in time is could not be checked');

        $this->answers['POST /customers/ctm_1/businesses'] = self::refused(401, ['code' => 'authentication_malformed']);
        $this->client->jsonRequest('PUT', $this->path('/tax-id'), ['countryCode' => 'AU', 'number' => '51 824 753 556']);
        self::assertSame([503, ErrorCode::ServiceUnavailable->type(), null], $this->unavailable(), 'the connection or our API, rather than the provider\'s answer');

        self::assertNull($this->read('/tax-id')['taxId']);
    }

    #[Test]
    public function everyCallOfAnAddOrARemoveSharesItsNineSecondsAndOneThatRunsOutIsNotSaved(): void
    {
        $this->signIn($this->owner);
        $this->slow = ['GET /customers' => 4, 'GET /customers/ctm_1/addresses' => 3, 'POST /customers/ctm_1/addresses' => 2];

        $this->client->jsonRequest('PUT', $this->path('/tax-id'), ['countryCode' => 'AU', 'number' => '51 824 753 556']);

        self::assertSame([503, ErrorCode::ServiceUnavailable->type(), 'tax_id_unchecked'], $this->unavailable(), 'the provider took the nine seconds before it was asked to check the number');
        self::assertNotContains('POST /customers/ctm_1/businesses', $this->asked);
        self::assertEqualsWithDelta(9.0, $this->allowed['GET /customers'], 0.01);
        self::assertEqualsWithDelta(2.0, $this->allowed['POST /customers/ctm_1/addresses'], 0.01, 'what the first three calls left');
        self::assertNull($this->read('/tax-id')['taxId']);

        $this->slow = [];
        $this->client->jsonRequest('PUT', $this->path('/tax-id'), ['countryCode' => 'AU', 'number' => '51 824 753 556']);
        self::assertResponseIsSuccessful();

        $this->client->request('DELETE', $this->path('/tax-id'));
        self::assertResponseStatusCodeSame(204);
        self::assertEqualsWithDelta(9.0, $this->allowed['PATCH /customers/ctm_1/businesses/biz_01'], 0.01);
    }

    #[Test]
    public function aBlankFieldOrACountryThatOffersNoTaxIdIsRefusedBeforeTheProviderIsAsked(): void
    {
        $this->signIn($this->owner);

        $this->client->jsonRequest('PUT', $this->path('/tax-id'), ['countryCode' => 'AU', 'number' => '   ']);
        self::assertResponseStatusCodeSame(422);
        $this->client->jsonRequest('PUT', $this->path('/tax-id'), ['countryCode' => 'US', 'number' => '12-3456789']);
        self::assertSame([422, ErrorCode::ValidationFailed->type()], $this->refusal());
        self::assertSame('tax_id_not_offered', $this->violation('countryCode'));
        self::assertSame([], $this->asked);
    }

    #[Test]
    public function removingTakesItOffAndRemovingAgainAfterARemoveThatHappenedEndsAsRemoved(): void
    {
        $account = $this->subscription()->getBillingAccount();
        $account->setProviderCustomerRef('ctm_1');
        $account->setTaxId('51 824 753 556', 'AU', 'biz_01');
        self::em()->flush();
        $this->signIn($this->owner);

        $this->answers['PATCH /customers/ctm_1/businesses/biz_01'] = self::refused(500);
        $this->client->request('DELETE', $this->path('/tax-id'));
        self::assertSame([503, ErrorCode::ServiceUnavailable->type()], $this->refusal());
        self::assertNotNull($this->read('/tax-id')['taxId'], 'a remove that did not work keeps it');

        $this->answers = [];
        $this->client->request('DELETE', $this->path('/tax-id'));
        self::assertResponseStatusCodeSame(204);
        self::assertNull($this->read('/tax-id')['taxId']);

        $this->client->request('DELETE', $this->path('/tax-id'));
        self::assertResponseStatusCodeSame(204, 'pressed again after a remove whose answer was lost');
        self::assertSame(['PATCH /customers/ctm_1/businesses/biz_01', 'PATCH /customers/ctm_1/businesses/biz_01'], $this->asked);
    }

    #[Test]
    public function anAdminReadsTheTaxIdAndTheListButIsRefusedEveryChange(): void
    {
        $admin = $this->member('admin@ire.events', SeededRole::Admin);
        $member = $this->member('member@ire.events', SeededRole::Member);
        $this->deliver($this->transaction('1', 'billed', '2027-01-02T09:00:00Z'));

        $this->signIn($admin);
        $this->read('/tax-id');
        $invoice = $this->invoices()['invoices'][0]['id'];
        $this->read('/invoices/' . $invoice . '/pdf');

        foreach ([['PUT', '/tax-id'], ['DELETE', '/tax-id'], ['POST', '/invoices/' . $invoice . '/pay']] as [$method, $path]) {
            $this->client->jsonRequest($method, $this->path($path), ['countryCode' => 'AU', 'number' => '51 824 753 556']);
            self::assertSame([403, ErrorCode::PermissionRequired->type()], $this->refusal(), $method . ' ' . $path);
        }

        $this->signIn($member);
        $this->client->request('GET', $this->path('/invoices'));
        self::assertResponseStatusCodeSame(403);
        self::assertSame(['GET /transactions/txn_1/invoice'], $this->asked, 'nothing but the download reached the provider');
    }

    #[Test]
    public function eachProviderStatusIsListedUnderItsOwnAndAnUnmatchedOneIsLoggedAndNotListed(): void
    {
        $logs = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($logs);

        $this->deliver($this->transaction('due', 'billed', '2027-01-05T09:00:00Z'));
        $this->deliver($this->transaction('failed', 'past_due', '2027-01-04T09:00:00Z'));
        $this->deliver($this->transaction('paid', 'completed', '2027-01-03T09:00:00Z'));
        $this->deliver($this->transaction('refunded', 'completed', '2027-01-02T09:00:00Z', adjusted: '0'));
        $this->deliver($this->transaction('partly', 'completed', '2027-01-01T09:00:00Z', adjusted: '10000'));
        $this->deliver($this->transaction('draft', 'ready', null));
        $this->deliver($this->transaction('cancelled', 'canceled', '2026-12-30T09:00:00Z'));
        $this->deliver($this->transaction('later', 'invented', '2026-12-29T09:00:00Z'));
        $this->signIn($this->owner);

        self::assertSame(
            [['SOI-due', 'due'], ['SOI-failed', 'failed'], ['SOI-paid', 'paid'], ['SOI-refunded', 'refunded'], ['SOI-partly', 'paid']],
            Vec\map($this->invoices()['invoices'], static fn (array $invoice): array => [$invoice['number'], $invoice['status']]),
        );
        self::assertSame(
            [['invented', 'txn_later']],
            Vec\map(
                Vec\filter($logs->getRecords(), static fn (LogRecord $record): bool => $record->level->isHigherThan(Level::Info) && Str\starts_with($record->message, 'A Paddle transaction has a status')),
                static fn (LogRecord $record): array => [$record->context['status'] ?? null, $record->context['transaction'] ?? null],
            ),
        );

        $first = $this->invoices()['invoices'][0];
        self::assertSame(['whatFor' => ['kind' => 'plan', 'plan' => 'enterprise', 'interval' => 'month'], 'total' => ['amount' => 27390, 'currency' => 'USD'], 'issuedAt' => '2027-01-05T09:00:00+00:00'], [
            'whatFor' => $first['whatFor'], 'total' => $first['total'], 'issuedAt' => $first['issuedAt'],
        ]);
    }

    #[Test]
    public function whatForNamesEachKindByTheFirstThatFitsAnyItem(): void
    {
        $plan = static fn (string $interval): array => ['price' => ['description' => 'enterprise ' . $interval, 'billing_cycle' => ['interval' => $interval, 'frequency' => 1]]];
        $pack = ['price' => ['name' => '5000 credits', 'description' => 'credits 5000', 'custom_data' => ['credits' => 5000]]];
        $other = ['price' => ['name' => 'Onboarding', 'description' => 'onboarding session']];
        $this->deliver($this->transaction('contract', 'billed', '2027-01-06T09:00:00Z', items: [$plan('month')], contract: true));
        $this->deliver($this->transaction('monthly', 'completed', '2027-01-05T09:00:00Z', items: [$plan('month')]));
        $this->deliver($this->transaction('yearly', 'completed', '2027-01-04T09:00:00Z', items: [$plan('year')]));
        $this->deliver($this->transaction('pack', 'completed', '2027-01-03T09:00:00Z', items: [$other, $pack], lineItems: ['Onboarding session', '5,000 credits']));
        $this->deliver($this->transaction('other', 'completed', '2027-01-02T09:00:00Z', items: [$other], lineItems: ['Onboarding session']));
        $this->deliver($this->transaction('several', 'completed', '2027-01-01T09:00:00Z', items: [$other, $pack, $plan('year')], lineItems: ['Onboarding session', '5,000 credits', 'Soirely Enterprise']));
        $this->signIn($this->owner);

        self::assertSame([
            ['kind' => 'contract'],
            ['kind' => 'plan', 'plan' => 'enterprise', 'interval' => 'month'],
            ['kind' => 'plan', 'plan' => 'enterprise', 'interval' => 'year'],
            ['kind' => 'credits', 'count' => 5000],
            ['kind' => 'item', 'name' => 'Onboarding session'],
            ['kind' => 'plan', 'plan' => 'enterprise', 'interval' => 'year'],
        ], Vec\map($this->invoices()['invoices'], static fn (array $invoice): mixed => $invoice['whatFor']));
    }

    #[Test]
    public function aContractsInvoiceIsListedWithNoPayNowAndReadsDueWhenPastDue(): void
    {
        $this->deliver($this->transaction('contract', 'past_due', '2027-01-02T09:00:00Z', contract: true));
        $this->signIn($this->owner);
        $invoice = $this->invoices()['invoices'][0];

        self::assertSame(['SOI-contract', 'due', ['kind' => 'contract']], [$invoice['number'], $invoice['status'], $invoice['whatFor']]);
        $this->client->request('POST', $this->path('/invoices/' . Type\string()->coerce($invoice['id']) . '/pay'));
        self::assertSame([409, ErrorCode::Conflict->type()], $this->refusal());
    }

    #[Test]
    public function aStatusChangeMovesTheInvoiceAndAnOlderEventChangesNothing(): void
    {
        $this->deliver($this->transaction('1', 'billed', '2027-01-02T09:00:00Z', updatedAt: '2027-01-02T09:00:00Z'));
        $this->deliver($this->transaction('1', 'completed', '2027-01-02T09:00:00Z', updatedAt: '2027-01-02T10:00:00Z', event: 'b'));
        $this->deliver($this->transaction('1', 'past_due', '2027-01-02T09:00:00Z', updatedAt: '2027-01-02T09:30:00Z', event: 'c'));
        $this->signIn($this->owner);

        self::assertSame('paid', $this->invoices()['invoices'][0]['status']);
    }

    #[Test]
    public function aRefundApprovedLaterReadsTheTransactionAgain(): void
    {
        $this->deliver($this->transaction('1', 'completed', '2027-01-02T09:00:00Z'));
        $refunded = $this->transaction('1', 'completed', '2027-01-02T09:00:00Z', adjusted: '0', updatedAt: '2027-01-31T08:30:00Z')['data'];
        $this->answers['GET /transactions/txn_1'] = self::answer($refunded);

        $this->deliver(['event_id' => 'evt_adj', 'event_type' => 'adjustment.updated', 'occurred_at' => '2027-01-10T09:00:00Z', 'data' => [
            'id' => 'adj_1', 'action' => 'refund', 'status' => 'approved', 'transaction_id' => 'txn_1',
        ]]);
        $this->signIn($this->owner);

        self::assertSame('refunded', $this->invoices()['invoices'][0]['status']);
    }

    #[Test]
    public function theFiltersApplyToEveryInvoiceAndShowMoreGivesTheNextTwenty(): void
    {
        foreach (\range(1, 25) as $day) {
            $billedAt = new DateTimeImmutable('2025-01-01T09:00:00Z')->modify('+' . $day . ' days');
            $this->deliver($this->transaction((string) $day, 1 === $day ? 'past_due' : 'completed', $billedAt->format(\DATE_ATOM)));
        }
        $this->signIn($this->owner);

        $page = $this->invoices();
        self::assertCount(20, $page['invoices']);
        self::assertTrue($page['more']);
        self::assertSame('SOI-25', $page['invoices'][0]['number'], 'newest first');

        $next = $this->invoices('?offset=20');
        self::assertCount(5, $next['invoices']);
        self::assertFalse($next['more']);

        $open = $this->invoices('?filter=open');
        self::assertSame(['SOI-1'], Vec\map($open['invoices'], static fn (array $invoice): string => $invoice['number']), 'the oldest, beyond the first twenty');
        self::assertCount(20, $this->invoices('?filter=paid')['invoices']);
    }

    #[Test]
    public function anEmptyListSaysSoAndAFilterThatMatchesNoneSaysThereAreSome(): void
    {
        $this->signIn($this->owner);
        self::assertSame(['invoices' => [], 'more' => false, 'any' => false], $this->invoices());

        $this->deliver($this->transaction('1', 'completed', '2027-01-02T09:00:00Z'));
        $this->signIn($this->owner);
        $open = $this->invoices('?filter=open');
        self::assertSame([[], true], [$open['invoices'], $open['any']]);
    }

    #[Test]
    public function downloadGivesTheProvidersPdfAndSaysSoWhenItDoesNot(): void
    {
        $this->deliver($this->transaction('1', 'completed', '2027-01-02T09:00:00Z'));
        $this->signIn($this->owner);
        $invoice = $this->invoices()['invoices'][0]['id'];

        self::assertSame(['url' => 'https://paddle.test/invoices/inv.pdf'], $this->read('/invoices/' . $invoice . '/pdf'));
        self::assertSame(9.0, $this->allowed['GET /transactions/txn_1/invoice'], 'the whole answer, inside the screen\'s 10 seconds');

        $this->answers['GET /transactions/txn_1/invoice'] = self::refused(404);
        $this->client->request('GET', $this->path('/invoices/' . $invoice . '/pdf'));
        self::assertSame([503, ErrorCode::ServiceUnavailable->type()], $this->refusal());

        $this->answers['GET /transactions/txn_1/invoice'] = new MockResponse('', ['error' => 'no answer in 9 seconds']);
        $this->client->request('GET', $this->path('/invoices/' . $invoice . '/pdf'));
        self::assertSame([503, ErrorCode::ServiceUnavailable->type()], $this->refusal(), 'no answer in time is no PDF');
    }

    #[Test]
    public function payNowOpensTheInvoicesOwnTransactionOnlyWhileItIsDueOrFailed(): void
    {
        $this->deliver($this->transaction('due', 'billed', '2027-01-02T09:00:00Z'));
        $this->deliver($this->transaction('paid', 'completed', '2027-01-01T09:00:00Z'));
        $this->signIn($this->owner);
        [$due, $paid] = Vec\map($this->invoices()['invoices'], static fn (array $invoice): string => $invoice['id']);

        $this->client->request('POST', $this->path('/invoices/' . $due . '/pay'));
        self::assertSame(['checkout' => ['transactionId' => 'txn_due']], Json\decode((string) $this->client->getResponse()->getContent()));
        $this->client->request('POST', $this->path('/invoices/' . $paid . '/pay'));
        self::assertSame([409, ErrorCode::Conflict->type()], $this->refusal());
    }

    #[Test]
    public function anotherOrganisationsInvoiceIsNotFound(): void
    {
        $this->deliver($this->transaction('1', 'completed', '2027-01-02T09:00:00Z'));
        $this->signIn($this->owner);
        $invoice = $this->invoices()['invoices'][0]['id'];
        $other = $this->found('GB', 'Acme Events');

        $this->client->request('GET', '/api/orgs/' . $other->getId()->toRfc4122() . '/billing/invoices/' . $invoice . '/pdf');
        self::assertSame([404, 'Not found.'], $this->notFound());

        foreach (['not-an-id', Uuid::v7()->toRfc4122()] as $unknown) {
            $this->client->request('GET', $this->path('/invoices/' . $unknown . '/pdf'));
            self::assertSame([404, 'Not found.'], $this->notFound(), $unknown);
            $this->client->request('POST', $this->path('/invoices/' . $unknown . '/pay'));
            self::assertSame([404, 'Not found.'], $this->notFound(), $unknown);
        }
    }

    /** @return array{int, string|null} */
    private function notFound(): array
    {
        $response = $this->client->getResponse();

        return [$response->getStatusCode(), Json\typed((string) $response->getContent(), Type\shape(['detail' => Type\optional(Type\string())], true))['detail'] ?? null];
    }

    #[Test]
    public function pricesFollowTheBuyerWithTaxWithoutATaxIdAndPlusItsNameWithOneOrWhereShownBeforeTax(): void
    {
        $this->signIn($this->owner);
        $plans = $this->read('/plans');
        self::assertSame(['name' => 'gst', 'shown' => 'included'], $plans['tax']);
        self::assertSame(['month' => 27390, 'year' => 273900], $this->priceOf($plans, 'enterprise'), 'USD 249 and 2,490 with 10% GST, as the provider works it out');

        $this->subscription()->getBillingAccount()->setTaxId('51 824 753 556', 'AU', 'biz_01');
        self::em()->flush();
        $plans = $this->read('/plans');
        self::assertSame(['name' => 'gst', 'shown' => 'plus'], $plans['tax']);
        self::assertSame(['month' => 24900, 'year' => 249000], $this->priceOf($plans, 'enterprise'));

        $us = $this->found('US', 'Acme Events');
        $this->client->request('GET', '/api/orgs/' . $us->getId()->toRfc4122() . '/billing/plans');
        self::assertSame(['name' => 'sales_tax', 'shown' => 'plus'], Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['tax' => Type\mixed()], true))['tax']);
    }

    #[Test]
    public function aCountryWithNoRowTakesTheDefaultAndANewAccountBillsInTheCountrysCurrency(): void
    {
        $brazil = $this->found('BR', 'Festa');
        $this->signIn($this->owner);

        self::assertSame('USD', self::service(SubscriptionRepository::class)->findCurrentOf($brazil->getId())->getBillingAccount()->getCurrency());
        $this->client->request('GET', '/api/orgs/' . $brazil->getId()->toRfc4122() . '/billing/plans');
        self::assertSame(['name' => 'sales_tax', 'shown' => 'included'], Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['tax' => Type\mixed()], true))['tax']);
        self::assertSame('EUR', self::service(SubscriptionRepository::class)->findCurrentOf($this->found('FR', 'Fête')->getId())->getBillingAccount()->getCurrency());
    }

    #[Test]
    public function whereThePlansAreNotSoldThePlanSaysSoCheckoutIsRefusedAndTalkToUsSendsTheCountry(): void
    {
        $unsold = $this->found('KP', 'Pyongyang Parties');
        $path = '/api/orgs/' . $unsold->getId()->toRfc4122() . '/billing';
        $this->signIn($this->owner);

        $this->client->request('GET', $path . '/plan');
        self::assertFalse(Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['sold' => Type\bool()], true))['sold']);
        $this->client->request('GET', $this->path('/plan'));
        self::assertTrue(Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['sold' => Type\bool()], true))['sold']);

        $this->client->jsonRequest('POST', $path . '/checkout', ['plan' => 'enterprise', 'interval' => 'month']);
        self::assertSame([409, ErrorCode::PlanChangeUnavailable->type()], $this->refusal());

        $this->client->jsonRequest('POST', $path . '/enquiry', ['plan' => 'enterprise']);
        self::assertSame(true, Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['sent' => Type\bool()], true))['sent']);
        $mail = Type\string()->coerce(self::em()->getConnection()->fetchOne("SELECT payload::text FROM scheduled_notifications WHERE type = 'mail.plan_enquiry'"));
        self::assertStringContainsString('Plans are not available in their country yet: North Korea (KP).', $mail);
        self::assertStringContainsString('folake@ire.events', $mail);

        $this->client->jsonRequest('POST', $path . '/enquiry', ['plan' => 'enterprise']);
        self::assertSame(false, Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['sent' => Type\bool()], true))['sent'], 'pressed again within 24 hours');
    }

    /** @param array<string, mixed> $options */
    private function paddle(string $method, string $url, array $options): MockResponse
    {
        $full = Str\strip_prefix($url, 'https://paddle.test');
        $path = Str\before($full, '?') ?? $full;
        $asked = $method . ' ' . $path;
        $this->asked[] = $asked;
        $this->allowed[$asked] = Type\float()->coerce($options['max_duration'] ?? 0.0);
        Clock\Clock::get()->sleep($this->slow[$asked] ?? 0);

        if (Iter\contains_key($this->answers, $asked)) {
            return $this->answers[$asked];
        }

        return match ($asked) {
            'GET /customers', 'GET /customers/ctm_1/addresses' => self::answer([]),
            'POST /customers' => self::answer(['id' => 'ctm_1']),
            'POST /customers/ctm_1/addresses' => self::answer(['id' => 'add_1']),
            'POST /customers/ctm_1/businesses' => self::answer(['id' => 'biz_01']),
            'PATCH /customers/ctm_1/businesses/biz_01' => self::answer(['id' => 'biz_01', 'status' => 'archived']),
            'GET /transactions/txn_1/invoice' => self::answer(['url' => 'https://paddle.test/invoices/inv.pdf']),
            // 10% tax on each price, as one line each.
            'POST /transactions/preview' => self::answer(['details' => ['line_items' => Vec\map(
                Type\shape(['items' => Type\vec(Type\shape(['price' => Type\shape(['unit_price' => Type\shape(['amount' => Type\numeric_string()], true)], true)], true))], true)
                    ->coerce(Json\decode(Type\string()->coerce($options['body'] ?? '')))['items'],
                static fn (array $item): array => ['totals' => ['total' => (string) Math\div((int) $item['price']['unit_price']['amount'] * 110, 100)]],
            )]]),
            default => self::fail('Paddle was asked ' . $asked . '.'),
        };
    }

    private static function answer(mixed $data, int $status = 200): MockResponse
    {
        return new MockResponse(Json\encode(['data' => $data]), ['http_code' => $status]);
    }

    /** @param array<string, mixed> $error */
    private static function refused(int $status, array $error = []): MockResponse
    {
        return new MockResponse(Json\encode(['error' => $error]), ['http_code' => $status]);
    }

    /** @param array<string, mixed> $plans */
    private function priceOf(array $plans, string $plan): mixed
    {
        foreach (Type\vec(Type\shape(['plan' => Type\string(), 'price' => Type\mixed()], true))->coerce($plans['plans']) as $one) {
            if ($plan === $one['plan']) {
                return $one['price'];
            }
        }

        self::fail('No ' . $plan . ' in Compare plans.');
    }

    /** @return array{invoices: list<array<string, mixed>>, more: bool, any: bool} */
    private function invoices(string $query = ''): array
    {
        return Type\shape([
            'invoices' => Type\vec(Type\dict(Type\string(), Type\mixed())),
            'more' => Type\bool(),
            'any' => Type\bool(),
        ])->coerce($this->read('/invoices' . $query));
    }

    /**
     * @param ?list<array<string, mixed>> $items
     * @param list<string>                $lineItems the product names the provider's PDF prints
     *
     * @return array<string, mixed>
     */
    private function transaction(
        string $id,
        string $status,
        ?string $billedAt,
        ?string $adjusted = null,
        string $updatedAt = '2027-01-31T08:00:00Z',
        string $event = 'a',
        ?array $items = null,
        array $lineItems = [],
        bool $contract = false,
    ): array {
        $custom = ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => 'enterprise'];

        return [
            'event_id' => 'evt_' . $id . '_' . $event,
            'event_type' => 'transaction.updated',
            'occurred_at' => $updatedAt,
            'data' => [
                'id' => 'txn_' . $id,
                'status' => $status,
                'invoice_number' => null === $billedAt ? null : 'SOI-' . $id,
                'billed_at' => $billedAt,
                'updated_at' => $updatedAt,
                'currency_code' => 'USD',
                'subscription_id' => null,
                'custom_data' => $contract ? ['organisation_id' => $custom['organisation_id'], 'contract_id' => '0190d6a4-0000-7000-8000-000000000613'] : $custom,
                'items' => $items ?? [['price' => ['description' => 'enterprise month', 'billing_cycle' => ['interval' => 'month', 'frequency' => 1]]]],
                'details' => [
                    'totals' => ['grand_total' => '27390'],
                    'line_items' => Vec\map($lineItems, static fn (string $name): array => ['product' => ['name' => $name]]),
                    'adjusted_totals' => null === $adjusted ? null : ['grand_total' => $adjusted],
                ],
            ],
        ];
    }

    /** @param array<string, mixed> $event */
    private function deliver(array $event): void
    {
        $body = Json\encode($event);
        $at = Clock\now()->getTimestamp();
        $this->client->request('POST', '/api/webhooks/paddle', server: ['HTTP_PADDLE_SIGNATURE' => $this->signature($body, $at)], content: $body);
        self::assertResponseStatusCodeSame(200);
        self::em()->clear();
    }

    private function signature(string $body, int $at, #[SensitiveParameter] string $secret = self::SECRET): string
    {
        return 'ts=' . $at . ';h1=' . \hash_hmac('sha256', $at . ':' . $body, $secret);
    }

    /** @return array{0: int, 1: ?string} */
    private function refusal(): array
    {
        $response = $this->client->getResponse();

        return [$response->getStatusCode(), Json\typed((string) $response->getContent(), Type\shape(['type' => Type\nullable(Type\string())], true))['type']];
    }

    /** @return array{0: int, 1: ?string, 2: ?string} the status, the problem's type and its reason */
    private function unavailable(): array
    {
        $response = $this->client->getResponse();
        $problem = Json\typed((string) $response->getContent(), Type\shape(['type' => Type\nullable(Type\string()), 'reason' => Type\optional(Type\string())], true));

        return [$response->getStatusCode(), $problem['type'], $problem['reason'] ?? null];
    }

    private function violation(string $field): ?string
    {
        $problem = Json\typed((string) $this->client->getResponse()->getContent(), Type\shape([
            'violations' => Type\vec(Type\shape(['propertyPath' => Type\string(), 'code' => Type\string()], true)),
        ], true));

        foreach ($problem['violations'] as $violation) {
            if ($field === $violation['propertyPath']) {
                return $violation['code'];
            }
        }

        return null;
    }

    /** @return array<string, mixed> */
    private function read(string $path): array
    {
        $this->client->request('GET', $this->path($path));
        self::assertResponseIsSuccessful($path);

        return Json\typed((string) $this->client->getResponse()->getContent(), Type\dict(Type\string(), Type\mixed()));
    }

    private function path(string $path): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/billing' . $path;
    }

    private function found(string $country, string $name = 'Ire Events'): Organisation
    {
        $owner = Type\instance_of(User::class)->coerce(self::em()->find(User::class, $this->owner->getId()));
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, $country, 'UTC');
        self::em()->flush();

        return $organisation;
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
