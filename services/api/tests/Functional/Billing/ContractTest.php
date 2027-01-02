<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Account\BillingAccountMoves;
use App\Domain\Billing\Command\EndReadOnlyCommand;
use App\Domain\Billing\Command\ReconcileCommand;
use App\Domain\Billing\Contract\Command\RunContractsCommand;
use App\Domain\Billing\Contract\ContractTerms;
use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\FirstUsSubscriptionAlert;
use App\Domain\Billing\Pricing\FoundingOffer;
use App\Domain\Organisation\Members\MembershipMachine;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\Contract;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\Subscription;
use App\Entity\SupportGrant;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\MembershipChannel;
use App\Enum\MembershipStatus;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Enum\SupportPermission;
use App\Integrations\Paddle\Command\ListContractInvoicesCommand;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\BeforeStatement;
use App\Tests\Double\RecordingLogger;
use App\Tests\Double\RecordingOwnerAlertSender;
use App\Tests\Traits\OnboardsAccounts;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use Doctrine\Persistence\ManagerRegistry;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Monolog\Handler\TestHandler;
use Monolog\Logger;
use Monolog\LogRecord;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Ref;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use RuntimeException;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** sc-613: staff put an organisation on an Enterprise contract, Paddle invoices it, its webhooks follow the payment, 30 days overdue is read-only that never stops a live event, and the term ends in a renewal or in Free with nothing deleted. */
final class ContractTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';
    /** @mago-expect lint:no-literal-password */
    private const string SECRET = 'test-paddle-webhook-secret';

    private const string SIGNED = '2026-09-30T14:00:00Z';

    private const string LISTED = 'GET /transactions?customer_id=ctm_1&collection_mode=manual&per_page=30';

    private User $owner;
    private User $staff;
    private Organisation $organisation;
    private bool $paddleSet = false;
    private bool $pdfGiven = true;

    /** @var ?Closure(): void */
    private ?Closure $whilePdfIsFetched = null;

    /** @var Ref<list<mixed>> */
    private Ref $answers;

    /** @var Ref<list<array{0: string, 1: mixed}>> */
    private Ref $sent;

    protected function setUp(): void
    {
        parent::setUp();
        /** @var Ref<list<mixed>> $answers */
        $answers = new Ref([]);
        $this->answers = $answers;
        /** @var Ref<list<array{0: string, 1: mixed}>> $sent */
        $sent = new Ref([]);
        $this->sent = $sent;
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::SIGNED));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Funmi Adeyemi', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'US', 'America/New_York');
        $this->staff = self::service(UserRegistrar::class)->register('ana@soirely.test', 'Ana Lima', self::PASSWORD)->user;
        self::onboard($this->staff, withOrganisation: false);
        self::em()->persist(new SupportGrant($this->staff, SupportPermission::Billing));
        self::em()->flush();
    }

    #[Test]
    public function staffSettingUpAContractIssuePaddlesManualInvoiceAndEnterpriseStartsOnItsFirstDayWithTheirNameAndReason(): void
    {
        $sent = $this->paddle(...self::issued('txn_1', '249000'));

        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['discount' => '', 'purchaseOrder' => 'PO-2026-0412']));

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $transaction = Type\dict(Type\string(), Type\mixed())->coerce(Iter\last($sent->value)[1] ?? null);
        self::assertSame('POST /transactions', Iter\last($sent->value)[0] ?? null);
        self::assertSame('manual', $transaction['collection_mode']);
        self::assertSame('billed', $transaction['status']);
        self::assertSame(['enable_checkout' => false, 'payment_terms' => ['interval' => 'day', 'frequency' => 30], 'purchase_order_number' => 'PO-2026-0412'], $transaction['billing_details']);
        self::assertSame('249000', Type\string()->coerce(Type\shape(['price' => Type\shape(['unit_price' => Type\shape(['amount' => Type\string()], true)], true)], true)->coerce(Type\vec(Type\mixed())->coerce($transaction['items'])[0])['price']['unit_price']['amount']));
        self::assertSame(
            [['txn_1', 249000, 'USD', '2026-10-30']],
            self::connection()->fetchAllNumeric('SELECT provider_ref, total, currency, due_on FROM contract_invoices'),
            'Net 30 from the day it was issued in New York',
        );
        self::assertSame(Plan::Free, $this->subscription()->getPlan(), 'the term starts tomorrow');

        self::mockTime(new DateTimeImmutable('2026-10-01T03:30:00Z'));
        $this->runContracts();
        self::assertSame(Plan::Free, $this->subscription()->getPlan(), 'still 30 September in New York');

        self::mockTime(new DateTimeImmutable('2026-10-01T04:00:00Z'));
        $this->runContracts();

        $subscription = $this->subscription();
        self::assertSame(Plan::Enterprise, $subscription->getPlan());
        self::assertSame(SubscriptionSource::Invoice, $subscription->getSource());
        self::assertEquals(new DateTimeImmutable('2026-10-01T04:00:00Z'), $subscription->getPeriodStart());
        self::assertEquals(new DateTimeImmutable('2027-10-01T04:00:00Z'), $subscription->getPeriodEnd());
        self::assertSame(
            [['plan', 'Ana Lima', 'Renewal signed by Folake Adeyemi.'], ['period_start', 'Ana Lima', 'Renewal signed by Folake Adeyemi.'], ['period_end', 'Ana Lima', 'Renewal signed by Folake Adeyemi.']],
            self::connection()->fetchAllNumeric("SELECT kind, actor_label, reason FROM subscription_changes WHERE kind IN ('plan', 'period_start', 'period_end') ORDER BY kind = 'period_end', kind = 'period_start', occurred_at"),
        );
        $audit = Type\shape(['actor_type' => Type\string(), 'actor_label' => Type\string(), 'changes' => Type\string()], true)->coerce(self::connection()->fetchAssociative("SELECT actor_type, actor_label, changes::text AS changes FROM audit_entries WHERE action = 'organisation.contract_set_up'"));
        self::assertSame(['agent', 'Ana Lima'], [$audit['actor_type'], $audit['actor_label']]);
        $changes = Type\dict(Type\string(), Type\vec(Type\mixed()))->coerce(Json\decode($audit['changes']));
        self::assertSame([null, 'Renewal signed by Folake Adeyemi.'], $changes['reason']);
        self::assertSame([null, 'net_30'], $changes['paymentTerms']);
        self::assertSame([null, ['finance@ire.events']], $changes['billingContacts']);

        $view = $this->as($this->owner, 'GET', $this->orgPath() . '/billing/contract');
        self::assertSame(200, $this->statusCode());
        self::assertSame(['startsOn' => '2026-10-01', 'endsOn' => '2027-09-30', 'price' => 249000, 'currency' => 'USD', 'paymentTerms' => 'net_30', 'purchaseOrder' => 'PO-2026-0412', 'billingContacts' => ['finance@ire.events']], $view['contract']);
    }

    #[Test]
    public function aDiscountComesOffWhatPaddleChargesAndTheCustomerSeesOnlyThePriceTheyPay(): void
    {
        $sent = $this->paddle(...self::issued('txn_1', '224100'));

        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '2026-09-30', 'discount' => '10', 'discountReason' => 'Launch partner']));

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertStringContainsString('"amount":"224100"', Json\encode(Iter\last($sent->value)[1] ?? null));
        self::assertSame([1000, 'Launch partner'], self::connection()->fetchNumeric('SELECT discount_basis_points, discount_reason FROM contracts'));
        $contract = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->orgPath() . '/billing/contract')['contract'] ?? null);
        self::assertSame(224100, $contract['price']);
        self::assertArrayNotHasKey('discount', $contract);
        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan(), 'a term that starts today starts at once');
    }

    #[Test]
    public function aDiscountThatLeavesHalfAMinorUnitRoundsItUpInWhatPaddleCharges(): void
    {
        $sent = $this->paddle(...self::issued('txn_1', '50001'));

        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['price' => '1,000.01', 'discount' => '50', 'discountReason' => 'Launch partner']));

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertStringContainsString('"amount":"50001"', Json\encode(Iter\last($sent->value)[1] ?? null));
    }

    #[Test]
    #[TestWith(['2027-05-16', '2027-05-16', '2027-06-15', 19900, 11940])]
    #[TestWith(['2027-05-16', '2027-05-16', '2028-05-15', 199000, 119400])]
    #[TestWith(['2028-04-15', '2028-02-29', '2029-02-28', 199000, 119400])]
    public function staffCanRecordAFirstGbContractAtTheFoundingPrice(string $cutoff, string $starts, string $ends, int $base, int $introductory): void
    {
        self::getContainer()->set(FoundingOffer::class, new FoundingOffer($cutoff));
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'London Events', 'GB', 'Europe/London');
        $sent = $this->paddle(...self::issued('txn_1', (string) $introductory, 'GBP'));

        $answer = $this->as($this->staff, 'GET', $this->contractFormPath());
        self::assertSame(200, $this->statusCode(), Json\encode($answer));
        self::assertSame('GBP', $answer['currency']);
        self::assertSame([
            'lastStart' => $cutoff,
            'hadContract' => false,
            'monthlyPrice' => 19900,
            'annualPrice' => 199000,
        ], $answer['foundingOffer']);

        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form([
            'startsOn' => $starts,
            'endsOn' => $ends,
            'price' => (string) Math\div($base, 100),
            'discount' => '40',
            'discountReason' => 'Founding customer',
        ]));

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertStringContainsString('"amount":"' . $introductory . '"', Json\encode(Iter\last($sent->value)[1] ?? null));
    }

    #[Test]
    #[TestWith(['', '2027-04-15', '2028-04-14', 'validation.contract_founding_unconfigured', []])]
    #[TestWith(['2027-04-15', '2027-04-16', '2028-04-15', 'validation.contract_founding_starts_after_cutoff', ['%date%' => '15 April 2027']])]
    #[TestWith(['2027-04-15', '2027-04-15', '2028-04-15', 'validation.contract_founding_term_too_long', []])]
    #[TestWith(['2028-04-15', '2028-02-29', '2029-03-01', 'validation.contract_founding_term_too_long', []])]
    /** @param array<string, string> $parameters */
    public function anIneligibleFoundingDiscountIsRefusedBesideItsReason(string $cutoff, string $starts, string $ends, string $key, array $parameters): void
    {
        self::getContainer()->set(FoundingOffer::class, new FoundingOffer($cutoff));
        $sent = $this->paddle();

        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form([
            'startsOn' => $starts,
            'endsOn' => $ends,
            'discount' => '40',
            'discountReason' => '  fOuNdInG cUsToMeR  ',
        ]));

        self::assertSame(422, $this->statusCode(), Json\encode($body));
        self::assertSame([
            'discountReason' => self::service(TranslatorInterface::class)->trans($key, $parameters, locale: 'en'),
        ], $this->violations($body));
        self::assertSame([], $sent->value);
        $this->assertNothingSaved();
    }

    #[Test]
    public function anEligibleFoundingDiscountStillRequiresFortyPercent(): void
    {
        self::getContainer()->set(FoundingOffer::class, new FoundingOffer('2027-04-15'));
        $sent = $this->paddle();

        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form([
            'startsOn' => '2027-04-15',
            'endsOn' => '2027-05-14',
            'discount' => '35',
            'discountReason' => 'Founding customer',
        ]));

        self::assertSame(422, $this->statusCode(), Json\encode($body));
        self::assertSame([
            'discountReason' => self::service(TranslatorInterface::class)->trans('validation.contract_founding_discount', locale: 'en'),
        ], $this->violations($body));
        self::assertSame([], $sent->value);
        $this->assertNothingSaved();
    }

    #[Test]
    public function theFirstFoundingContractKeepsItsPriceAndARepeatCannotUseTheDiscount(): void
    {
        self::getContainer()->set(FoundingOffer::class, new FoundingOffer('2027-04-15'));
        $sent = $this->paddle(...self::issued('txn_1', '60000'));
        $partial = $this->form([
            'startsOn' => '2027-04-15',
            'endsOn' => '2027-04-27',
            'price' => '600',
            'discount' => '40',
            'discountReason' => 'Founding customer',
        ]);
        $this->as($this->staff, 'POST', $this->contractsPath(), $partial);

        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertStringContainsString('"amount":"36000"', Json\encode(Iter\last($sent->value)[1] ?? null));

        $repeat = $this->as($this->staff, 'GET', $this->contractFormPath());
        self::assertTrue($repeat['foundingOffer']['hadContract']);

        $repeatRefusal = $this->as($this->staff, 'POST', $this->contractsPath(), [...$partial, 'startsOn' => '2027-04-14']);
        self::assertSame(422, $this->statusCode(), Json\encode($repeatRefusal));
        self::assertSame([
            'discountReason' => self::service(TranslatorInterface::class)->trans('validation.contract_founding_repeat_contract', ['%organisation%' => $this->organisation->getName()], locale: 'en'),
        ], $this->violations($repeatRefusal));
        self::mockTime(new DateTimeImmutable('2027-04-16T00:00:00Z'));
        self::assertSame(
            [[60000, 4000, 'Founding customer', '2027-04-15', '2027-04-27']],
            self::connection()->fetchAllNumeric('SELECT price, discount_basis_points, discount_reason, starts_on, ends_on FROM contracts'),
        );
    }

    #[Test]
    public function aRefusalFromPaddleSavesNothingAndStaffSeePaddlesReason(): void
    {
        $this->paddle(
            ['data' => [['id' => 'ctm_1']]],
            ['data' => []],
            ['data' => ['id' => 'add_1']],
            new MockResponse(Json\encode(['error' => ['type' => 'request_error', 'code' => 'bad_request', 'detail' => 'The customer address has no country for tax']]), ['http_code' => 400]),
        );

        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form());

        self::assertSame(409, $this->statusCode(), Json\encode($body));
        self::assertSame(ErrorCode::Conflict->type(), $body['type']);
        self::assertSame('The customer address has no country for tax', $body['reason']);
        self::assertSame(0, self::connection()->fetchOne('SELECT count(*) FROM contracts'));
        self::assertSame(0, self::connection()->fetchOne('SELECT count(*) FROM contract_invoices'));
        self::assertSame(0, self::connection()->fetchOne("SELECT count(*) FROM audit_entries WHERE action = 'organisation.contract_set_up'"));
        self::assertSame(Plan::Free, $this->subscription()->getPlan());
    }

    #[Test]
    public function aSaveThatFailsAfterPaddleIssuedTheInvoiceCancelsItBeforeAnsweringAndSavesNothing(): void
    {
        $sent = $this->paddle(...[...self::unreadable('txn_9'), ['data' => ['id' => 'txn_9', 'status' => 'canceled']]]);

        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form());

        self::assertSame(500, $this->statusCode(), Json\encode($body));
        self::assertSame([ErrorCode::InternalError->type(), 'cancelled'], [$body['type'], $body['invoice'] ?? null]);
        self::assertSame(['PATCH /transactions/txn_9', ['status' => 'canceled']], Iter\last($sent->value));
        self::assertCount(1, Vec\filter($sent->value, static fn (array $one): bool => 'POST /transactions' === $one[0]));
        $this->assertNothingSaved();
    }

    #[Test]
    public function aSaveThatFailsWhileWritingTheContractAfterPaddleIssuedTheInvoiceCancelsItAndSavesNothing(): void
    {
        $sent = $this->paddle(...[...self::issued('txn_1', '249000'), ['data' => ['id' => 'txn_1', 'status' => 'canceled']]]);
        self::connection()->executeStatement(<<<'SQL'
            CREATE FUNCTION refuse_contract_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'no contract audit today'; END $$;
            CREATE TRIGGER refuse_contract_audit BEFORE INSERT ON audit_entries FOR EACH ROW WHEN (NEW.action = 'organisation.contract_set_up') EXECUTE FUNCTION refuse_contract_audit();
            SQL);

        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form());

        self::connection()->executeStatement('DROP TRIGGER refuse_contract_audit ON audit_entries; DROP FUNCTION refuse_contract_audit()');
        self::serviceById('doctrine', ManagerRegistry::class)->resetManager();
        self::assertSame(500, $this->statusCode(), Json\encode($body));
        self::assertSame([ErrorCode::InternalError->type(), 'cancelled'], [$body['type'], $body['invoice'] ?? null]);
        self::assertSame(['PATCH /transactions/txn_1', ['status' => 'canceled']], Iter\last($sent->value));
        $this->assertNothingSaved();
    }

    #[Test]
    public function aCancelThatFailsSavesNothingAndIsTheFailureNobodyCanSettle(): void
    {
        $sent = $this->paddle(...[...self::unreadable('txn_9'), new MockResponse('{}', ['http_code' => 500])]);

        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form());

        self::assertSame(500, $this->statusCode(), Json\encode($body));
        self::assertSame([ErrorCode::InternalError->type(), null], [$body['type'], $body['invoice'] ?? null]);
        self::assertSame('PATCH /transactions/txn_9', Iter\last($sent->value)[0] ?? null);
        $this->assertNothingSaved();
    }

    #[Test]
    public function anInvoicePaddleAnswersWithAnIdAContractHoldsIsNeverCancelled(): void
    {
        $this->started();
        [, , , , $again] = self::issued('txn_1', '249000');
        $sent = $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], $again);

        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '2027-10-01', 'endsOn' => '2028-09-30']));

        self::assertSame(500, $this->statusCode(), Json\encode($body));
        self::assertSame([ErrorCode::InternalError->type(), null], [$body['type'], $body['invoice'] ?? null]);
        self::assertSame([], Vec\filter($sent->value, static fn (array $one): bool => Str\starts_with($one[0], 'PATCH')));
        self::assertSame(1, self::connection()->fetchOne('SELECT count(*) FROM contracts'));
        self::assertSame(1, self::connection()->fetchOne("SELECT count(*) FROM audit_entries WHERE action = 'organisation.contract_set_up'"));
    }

    #[Test]
    public function aContractSavedWithItsInvoiceIsASuccessEvenWhenItsTermFailsToStartAndTheHourlyRunStartsIt(): void
    {
        $this->paddle(...self::issued('txn_1', '249000'));
        self::connection()->executeStatement(<<<'SQL'
            CREATE FUNCTION refuse_subscription_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'no subscription change today'; END $$;
            CREATE TRIGGER refuse_subscription_change BEFORE INSERT ON subscription_changes FOR EACH ROW EXECUTE FUNCTION refuse_subscription_change();
            SQL);

        $logs = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($logs);

        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '2026-09-30']));

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertTrue(Iter\any($logs->getRecords(), static fn (LogRecord $record): bool => Str\starts_with($record->message, 'A saved contract\'s term did not start')));
        self::assertSame(Type\string()->coerce(self::connection()->fetchOne('SELECT id FROM contracts')), $body['id']);
        self::assertSame(['txn_1'], self::connection()->fetchFirstColumn('SELECT provider_ref FROM contract_invoices'));
        self::assertSame(1, self::connection()->fetchOne("SELECT count(*) FROM audit_entries WHERE action = 'organisation.contract_set_up'"));

        self::connection()->executeStatement('DROP TRIGGER refuse_subscription_change ON subscription_changes; DROP FUNCTION refuse_subscription_change()');
        self::serviceById('doctrine', ManagerRegistry::class)->resetManager();
        self::assertSame(Plan::Free, $this->subscription()->getPlan());
        $this->at('2026-09-30T15:00:00Z');
        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan());
    }

    #[Test]
    public function aSaveSentAgainUnderItsKeyAnswersAsTheFirstAndPaddleIssuesOneInvoice(): void
    {
        $sent = $this->paddle(...self::issued('txn_1', '249000'));
        $key = Uuid::v4()->toRfc4122();

        $first = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(), $key);
        self::assertSame(201, $this->statusCode(), Json\encode($first));
        $again = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(), $key);

        self::assertSame(201, $this->statusCode(), Json\encode($again));
        self::assertSame($first, $again);
        self::assertCount(1, Vec\filter($sent->value, static fn (array $one): bool => 'POST /transactions' === $one[0]));
        self::assertSame(1, self::connection()->fetchOne('SELECT count(*) FROM contracts'));
        self::assertSame(1, self::connection()->fetchOne("SELECT count(*) FROM audit_entries WHERE action = 'organisation.contract_set_up'"));

        $changed = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['reason' => 'Signed again.']), $key);
        self::assertSame(422, $this->statusCode(), Json\encode($changed));
        self::assertSame(ErrorCode::IdempotencyKeyReused->type(), $changed['type']);

        self::mockTime(new DateTimeImmutable(self::SIGNED)->modify('+25 hours'));
        $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], self::issued('txn_2', '249000')[4]);
        $later = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '2027-10-01', 'endsOn' => '2028-09-30']), Uuid::v4()->toRfc4122());
        self::assertSame(201, $this->statusCode(), Json\encode($later));
        self::assertSame(2, self::connection()->fetchOne('SELECT count(*) FROM contracts'));
    }

    #[Test]
    public function aKeyThatFailedSavesAnewWithTheSameValues(): void
    {
        $this->paddle(...[...self::unreadable('txn_9'), ['data' => ['id' => 'txn_9', 'status' => 'canceled']]]);
        $key = Uuid::v4()->toRfc4122();
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(), $key);
        self::assertSame(500, $this->statusCode());

        $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], self::issued('txn_1', '249000')[4]);
        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(), $key);

        self::assertSame(201, $this->statusCode(), Json\encode($body));
        self::assertSame(['txn_1'], self::connection()->fetchFirstColumn('SELECT provider_ref FROM contract_invoices'));
    }

    #[Test]
    public function theInvoiceOfASavePaddleAnswered5xxIsCancelledByTheFirstRunThatReachesPaddleAndOnlyOnce(): void
    {
        $save = $this->unansweredSave();
        $logs = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($logs);

        $sent = $this->paddle();
        $this->at('2026-09-30T14:04:00Z');
        self::assertSame([], $sent->value, 'A save in its first 5 minutes may still be in progress.');

        $sent = $this->paddle(new MockResponse('{}', ['http_code' => 503]));
        $this->at('2026-09-30T14:05:00Z');
        self::assertSame([self::LISTED], Vec\map($sent->value, static fn (array $one): string => $one[0]));
        self::assertTrue(Iter\any($logs->getRecords(), static fn (LogRecord $record): bool => Str\starts_with($record->message, 'Billing: the contracts run could not list')));

        $sent = $this->paddle(['data' => [self::transaction('txn_9', 'billed', $save)]], ['data' => ['id' => 'txn_9', 'status' => 'canceled']]);
        $this->at('2026-09-30T15:05:00Z');
        self::assertSame([[self::LISTED, null], ['PATCH /transactions/txn_9', ['status' => 'canceled']]], $sent->value);

        $sent = $this->paddle();
        $this->at('2026-09-30T16:05:00Z');
        self::assertSame([], $sent->value);
        $this->assertNothingSaved();
    }

    #[Test]
    public function theInvoiceOfASaveWhoseCancelFailedIsCancelledByTheRun(): void
    {
        $this->paddle(...[...self::unreadable('txn_9'), new MockResponse('{}', ['http_code' => 500])]);
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form());
        self::assertSame(500, $this->statusCode());
        $save = $this->openSave();

        $sent = $this->paddle(['data' => [self::transaction('txn_9', 'billed', $save)]], ['data' => ['id' => 'txn_9', 'status' => 'canceled']]);
        $this->at('2026-09-30T14:05:00Z');

        self::assertSame([[self::LISTED, null], ['PATCH /transactions/txn_9', ['status' => 'canceled']]], $sent->value);
    }

    #[Test]
    public function aSaveTheApiStoppedInBetweenPaddleBillingAndTheContractBeingSavedHasItsInvoiceCancelled(): void
    {
        $this->paddle(...self::issued('txn_1', '249000'));
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form());
        self::assertSame(201, $this->statusCode());
        $save = Type\string()->coerce(self::connection()->fetchOne('SELECT id FROM contract_saves'));
        // What a stop before the save's transaction commits leaves: Paddle's invoice, the save begun, nothing of the contract.
        self::connection()->executeStatement("DELETE FROM audit_entries WHERE action = 'organisation.contract_set_up'");
        self::connection()->executeStatement('DELETE FROM invoices');
        self::connection()->executeStatement('DELETE FROM contracts');
        self::connection()->executeStatement('UPDATE contract_saves SET settled_at = NULL');

        $sent = $this->paddle(['data' => [self::transaction('txn_1', 'billed', $save)]], ['data' => ['id' => 'txn_1', 'status' => 'canceled']]);
        $this->at('2026-09-30T14:05:00Z');

        self::assertSame([[self::LISTED, null], ['PATCH /transactions/txn_1', ['status' => 'canceled']]], $sent->value);
        $this->assertNothingSaved();
    }

    #[Test]
    public function aSavePaddleIssuedNoInvoiceForIsSettledWithNothingCancelled(): void
    {
        $this->unansweredSave();

        $sent = $this->paddle(['data' => []]);
        $this->at('2026-09-30T14:05:00Z');
        self::assertSame([[self::LISTED, null]], $sent->value);

        $sent = $this->paddle();
        $this->at('2026-09-30T15:05:00Z');
        self::assertSame([], $sent->value);
    }

    #[Test]
    public function onlyTheUnpaidInvoicesOfTheSaveAreCancelledNeverOneAContractHoldsOrOneThatIsNotAContractsAndAPaidOrUnknownOneIsLoggedOnce(): void
    {
        $this->started();
        $save = $this->unansweredSave(['startsOn' => '2027-10-01', 'endsOn' => '2028-09-30']);
        $kept = Type\string()->coerce(self::connection()->fetchOne('SELECT id FROM contracts'));
        $logs = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($logs);

        $sent = $this->paddle(['data' => [
            self::transaction('txn_1', 'billed', $save),
            self::transaction('txn_1b', 'billed', $kept),
            ['id' => 'txn_sub', 'status' => 'billed', 'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => 'pro']],
            ['id' => 'txn_pack', 'status' => 'billed', 'custom_data' => null],
            self::transaction('txn_9', 'billed', $save),
            self::transaction('txn_8', 'past_due', $save),
            self::transaction('txn_7', 'draft', $save),
            self::transaction('txn_6', 'ready', $save),
            self::transaction('txn_5', 'canceled', $save),
            self::transaction('txn_4', 'completed', $save),
            self::transaction('txn_3', 'paid', $save),
            self::transaction('txn_2', 'disputed', $save),
        ]], ...Vec\fill(4, static fn (string $path): array => ['data' => ['id' => Str\after_last($path, '/'), 'status' => 'canceled']]));
        $this->at('2026-10-01T13:05:00Z');

        self::assertSame(
            [self::LISTED, 'PATCH /transactions/txn_9', 'PATCH /transactions/txn_8', 'PATCH /transactions/txn_7', 'PATCH /transactions/txn_6'],
            Vec\map($sent->value, static fn (array $one): string => $one[0]),
        );
        $errors = static fn (): array => Vec\map(
            Vec\filter($logs->getRecords(), static fn (LogRecord $record): bool => 'ERROR' === $record->level->getName()),
            static fn (LogRecord $record): string => $record->message,
        );
        self::assertSame([
            'Billing: Ìrè Events paid invoice txn_4, issued for a contract save Soirely did not keep. Refund it in Paddle.',
            'Billing: Ìrè Events paid invoice txn_3, issued for a contract save Soirely did not keep. Refund it in Paddle.',
            'Billing: invoice txn_2 of Ìrè Events, issued for a contract save Soirely did not keep, is disputed, so it was not cancelled. Look at it in Paddle.',
        ], $errors());

        $sent = $this->paddle();
        $this->at('2026-10-01T14:05:00Z');
        self::assertSame([], $sent->value);
        self::assertCount(3, $errors());
        self::assertSame(['txn_1'], self::connection()->fetchFirstColumn('SELECT provider_ref FROM contract_invoices'));
    }

    #[Test]
    public function aSaveSentAgainAfterOneThatDidNotFinishKeepsItsOwnInvoiceAndTheRunCancelsOnlyTheEarlierOne(): void
    {
        $key = Uuid::v4()->toRfc4122();
        $first = $this->unansweredSave(key: $key);
        $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], self::issued('txn_2', '249000')[4]);
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(), $key);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $kept = Type\string()->coerce(self::connection()->fetchOne('SELECT id FROM contracts'));
        self::assertNotSame($first, $kept);

        $sent = $this->paddle(['data' => [self::transaction('txn_1', 'billed', $first), self::transaction('txn_2', 'billed', $kept)]], ['data' => ['id' => 'txn_1', 'status' => 'canceled']]);
        $this->at('2026-09-30T14:05:00Z');

        self::assertSame([[self::LISTED, null], ['PATCH /transactions/txn_1', ['status' => 'canceled']]], $sent->value);
        self::assertSame(['txn_2'], self::connection()->fetchFirstColumn('SELECT provider_ref FROM contract_invoices'));
    }

    #[Test]
    public function theRunReadsEveryPageOfTheCustomersTransactions(): void
    {
        $save = $this->unansweredSave();

        $sent = $this->paddle(
            ['data' => [], 'meta' => ['pagination' => ['per_page' => 30, 'next' => 'https://paddle.test/transactions?after=txn_0&customer_id=ctm_1', 'has_more' => true]]],
            ['data' => [self::transaction('txn_9', 'billed', $save)], 'meta' => ['pagination' => ['per_page' => 30, 'next' => 'https://paddle.test/transactions?after=txn_9&customer_id=ctm_1', 'has_more' => false]]],
            ['data' => ['id' => 'txn_9', 'status' => 'canceled']],
        );
        $this->at('2026-09-30T14:05:00Z');

        self::assertSame([self::LISTED, 'GET /transactions?after=txn_0&customer_id=ctm_1', 'PATCH /transactions/txn_9'], Vec\map($sent->value, static fn (array $one): string => $one[0]));
    }

    #[Test]
    public function aSaveThatFinishedRefusedOrHadItsInvoiceCancelledLeavesTheRunNothingToAsk(): void
    {
        $this->paddle(
            ['data' => []],
            ['data' => ['id' => 'ctm_1']],
            ['data' => []],
            ['data' => ['id' => 'add_1']],
            new MockResponse(Json\encode(['error' => ['type' => 'request_error', 'code' => 'bad_request', 'detail' => 'No']]), ['http_code' => 400]),
        );
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form());
        self::assertSame(409, $this->statusCode());
        $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], self::unreadable('txn_9')[4], ['data' => ['id' => 'txn_9', 'status' => 'canceled']]);
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form());
        self::assertSame(500, $this->statusCode());
        $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], self::issued('txn_1', '249000')[4]);
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form());
        self::assertSame(201, $this->statusCode());

        $sent = $this->paddle();
        $this->at('2026-09-30T15:05:00Z');

        self::assertSame(3, self::connection()->fetchOne('SELECT count(*) FROM contract_saves WHERE settled_at IS NOT NULL'));
        self::assertSame([], $sent->value);
    }

    #[Test]
    public function aSaveWithNoKeyOrWithOneStillBeingSavedIsRefusedAndIssuesNothing(): void
    {
        $sent = $this->paddle();

        $none = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(), '');
        self::assertSame(400, $this->statusCode(), Json\encode($none));
        self::assertSame(ErrorCode::IdempotencyKeyRequired->type(), $none['type']);

        $key = Uuid::v4()->toRfc4122();
        $other = DriverManager::getConnection(self::connection()->getParams());
        $other->executeStatement('SELECT pg_advisory_lock(hashtextextended(:hold, 0))', ['hold' => 'contract-save:' . $this->staff->getId()->toRfc4122() . ':' . $key]);

        try {
            $busy = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(), $key);
        } finally {
            $other->close();
        }

        self::assertSame(409, $this->statusCode(), Json\encode($busy));
        self::assertSame([ErrorCode::Conflict->type(), null], [$busy['type'], $busy['reason'] ?? null]);
        self::assertSame([], $sent->value);
        $this->assertNothingSaved();
    }

    #[Test]
    public function theFormRefusesEachProblemBesideItsFieldAndSendsNothingToPaddle(): void
    {
        $sent = $this->paddle();

        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form([
            'startsOn' => '2026-10-01',
            'endsOn' => '2026-10-01',
            'price' => '0',
            'discount' => '100',
            'discountReason' => 'Launch partner',
            'purchaseOrder' => Str\repeat('Ì', 101),
            'billingContacts' => ['', 'finance at ire'],
            'reason' => ' ',
        ]));

        self::assertSame(422, $this->statusCode());
        self::assertSame([], $sent->value);
        self::assertSame([
            'endsOn' => 'Enter an end date after the start date.',
            'price' => 'Enter a price above 0.',
            'discount' => 'Enter a discount above 0 and below 100, or leave it empty.',
            'purchaseOrder' => 'Shorten the purchase order number to 100 characters or fewer.',
            'billingContacts[1]' => 'That does not look like an email address. Check it has an @ and a domain.',
            'reason' => 'Enter the reason for this change. It goes in the audit log.',
        ], $this->violations($body));

        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '', 'endsOn' => '', 'price' => '', 'discount' => '12.5', 'discountReason' => '', 'purchaseOrder' => Str\repeat('Ì', 100), 'billingContacts' => ['']]));

        self::assertSame([
            'startsOn' => 'Enter the date the term starts.',
            'endsOn' => 'Enter the date the term ends.',
            'price' => 'Enter the price for the term.',
            'discountReason' => 'Enter the reason for the discount.',
            'billingContacts[0]' => 'Enter at least one billing contact.',
        ], $this->violations($body), 'a hundred characters as the person sees them is not too many');
        self::assertSame([], $sent->value);
        self::assertSame(0, self::connection()->fetchOne('SELECT count(*) FROM contracts'));
    }

    #[Test]
    public function onlyStaffWithTheBillingPermissionReachTheFormAndEveryoneElseFindsNothing(): void
    {
        $this->as($this->owner, 'POST', $this->contractsPath(), $this->form());
        self::assertSame(404, $this->statusCode(), 'the organisation\'s own owner is not staff');
        $this->as($this->owner, 'GET', '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/contract');
        self::assertSame(404, $this->statusCode());
        self::assertSame(['permissions' => []], $this->as($this->owner, 'GET', '/api/support/me'));

        self::assertSame(['permissions' => ['billing']], $this->as($this->staff, 'GET', '/api/support/me'));
        $form = $this->as($this->staff, 'GET', '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/contract');
        self::assertSame(200, $this->statusCode());
        self::assertSame(['id' => $this->organisation->getId()->toRfc4122(), 'name' => 'Ìrè Events'], $form['organisation']);
        self::assertSame('USD', $form['currency']);
        self::assertSame('Ana Lima', $form['staff']);
    }

    #[Test]
    public function eachGrantOrRevokeThatChangesSomethingIsAuditedAsTheConsoleAndOneThatChangesNothingIsNot(): void
    {
        $this->grant('--revoke');
        $this->grant('--revoke');
        $this->grant();
        $this->grant();

        self::assertSame(
            [
                ['system', 'console', 'User', $this->staff->getId()->toRfc4122(), 'support.permission_changed', '{"billing": [true, false]}'],
                ['system', 'console', 'User', $this->staff->getId()->toRfc4122(), 'support.permission_changed', '{"billing": [false, true]}'],
            ],
            self::connection()->fetchAllNumeric("SELECT actor_type, actor_label, subject_type, subject_id::text, action, changes::jsonb::text FROM audit_entries WHERE action LIKE 'support.%' ORDER BY occurred_at, id"),
        );
    }

    #[Test]
    public function aContractInvoiceIssuedBeforeTaxAndInvoicesIsListedThereAsPaddleHasItNow(): void
    {
        $this->started();
        self::connection()->executeStatement('DELETE FROM invoices');
        $paid = ['id' => 'txn_1', 'status' => 'completed', 'invoice_number' => 'SOI-0412', 'billed_at' => self::SIGNED, 'updated_at' => '2026-11-02T09:00:00Z', 'currency_code' => 'USD', 'custom_data' => ['contract_id' => 'a contract'], 'details' => ['totals' => ['grand_total' => '249000']]];
        $this->paddle(['data' => $paid], ['data' => $paid]);

        $command = self::service(ListContractInvoicesCommand::class);
        self::assertSame(0, $command(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())));
        self::assertSame(0, $command(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())), 'run again');

        self::assertSame(
            [['txn_1', 'SOI-0412', 'paid', 249000]],
            self::connection()->fetchAllNumeric('SELECT provider_ref, number, status, total FROM invoices'),
        );
    }

    #[Test]
    public function paddlesWebhooksListTheInvoiceDueAndPaidAndTheStandingFollowsTheListEachStatusLineWithItsEventId(): void
    {
        $this->started();

        $this->deliver($this->invoiceEvent('evt_billed', 'transaction.billed', '2026-10-01T09:00:00Z', 'billed', '249000'));
        self::assertSame(['due', 249000], $this->listedAndOwed());
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus());

        self::mockTime(new DateTimeImmutable('2026-10-31T09:00:00Z'));
        $this->deliver($this->invoiceEvent('evt_past_due', 'transaction.past_due', '2026-10-31T09:00:00Z', 'past_due', '249000'));
        self::assertSame(['due', 249000], $this->listedAndOwed(), 'a contract\'s invoice past its date is listed Due');
        self::assertSame(SubscriptionStatus::PastDue, $this->subscription()->getStatus());

        $this->deliver($this->invoiceEvent('evt_past_due', 'transaction.past_due', '2026-10-31T09:00:00Z', 'past_due', '249000'));
        $this->deliver($this->invoiceEvent('evt_billed_late', 'transaction.billed', '2026-10-01T08:00:00Z', 'billed', '100'));
        self::assertSame(['due', 249000], $this->listedAndOwed(), 'a repeat and an older event change nothing');

        self::mockTime(new DateTimeImmutable('2026-11-02T09:00:00Z'));
        $this->deliver($this->invoiceEvent('evt_paid', 'transaction.completed', '2026-11-02T09:00:00Z', 'completed', '0'));
        self::assertSame(['paid', 0], $this->listedAndOwed());
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus());
        self::assertSame(
            [['evt_past_due', 'active', 'past_due'], ['evt_paid', 'past_due', 'active']],
            self::connection()->fetchAllNumeric("SELECT actor_label, from_value, to_value FROM subscription_changes WHERE kind = 'status' ORDER BY occurred_at"),
        );
        self::assertSame(0, self::connection()->fetchOne("SELECT count(*) FROM scheduled_notifications WHERE type = 'billing.status'"), 'a contract\'s emails are its own, not a card\'s');
        self::assertSame(0, self::connection()->fetchOne('SELECT count(*) FROM billing_accounts WHERE payment_method_type IS NOT NULL'), 'a bank transfer is not a payment method');
    }

    #[Test]
    public function aCapturedPaymentOfAUsContractInvoiceAlertsTheOwner(): void
    {
        $sender = new RecordingOwnerAlertSender();
        self::getContainer()->set(FirstUsSubscriptionAlert::class, new FirstUsSubscriptionAlert(self::connection(), $sender, new RecordingLogger()));
        $this->started();
        self::assertSame(0, self::connection()->fetchOne('SELECT count(*) FROM first_us_subscription_alerts'));

        self::mockTime(new DateTimeImmutable('2026-11-02T09:00:00Z'));
        $this->deliver($this->invoiceEvent('evt_contract_paid', 'transaction.completed', '2026-11-02T09:00:00Z', 'completed', '0'));

        self::assertSame(['paid', 0], $this->listedAndOwed());
        self::assertCount(1, $sender->attempts);
        self::assertSame('First paid subscription from a US organisation on 2026-11-02 (UTC). See sc-201497.', $sender->attempts[0]['message']);
    }

    #[Test]
    public function aPastDueOlderThanThePaymentChangesNeitherTheListNorTheBanner(): void
    {
        $this->started();
        self::mockTime(new DateTimeImmutable('2026-11-02T09:00:00Z'));

        $this->deliver($this->invoiceEvent('evt_paid', 'transaction.paid', '2026-11-02T09:00:00Z', 'paid', '0'));
        $this->deliver($this->invoiceEvent('evt_past_due', 'transaction.past_due', '2026-10-31T09:00:00Z', 'past_due', '249000'));

        self::assertSame(['paid', 0], $this->listedAndOwed());
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus());
        $this->as($this->owner, 'GET', '/api/orgs');
        self::assertNull($this->organisationJson()['overdueInvoice']);
        $this->at('2026-11-06T12:00:00Z');
        self::assertSame([], $this->mails('mail.contract_invoice'));
    }

    #[Test]
    public function anInvoicePaddleCancelsIsUnlistedAndNothingChasesItAndItsReadOnlyIsLifted(): void
    {
        $this->started();
        $logs = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($logs);
        $this->deliver($this->invoiceEvent('evt_past_due', 'transaction.past_due', '2026-10-31T09:00:00Z', 'past_due', '249000'));
        $this->at('2026-11-30T12:00:00Z');
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus());
        $mailed = Iter\count($this->mails('mail.contract_invoice'));

        $this->deliver($this->invoiceEvent('evt_canceled', 'transaction.canceled', '2026-11-30T12:00:00Z', 'canceled', '249000'));
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus(), 'restored by the webhook itself');
        self::assertSame([null], self::connection()->fetchFirstColumn('SELECT status FROM invoices'));
        self::assertSame([], Type\vec(Type\mixed())->coerce($this->as($this->owner, 'GET', $this->orgPath() . '/billing/invoices')['invoices'] ?? null));
        self::assertNull($this->organisationJson('/api/orgs')['overdueInvoice']);
        self::assertFalse(Iter\any($logs->getRecords(), static fn (LogRecord $record): bool => Str\starts_with($record->message, 'A Paddle transaction has a status')), 'a cancelled invoice is an expected one');

        $this->deliver($this->invoiceEvent('evt_past_due_late', 'transaction.past_due', '2026-11-01T09:00:00Z', 'past_due', '249000'));
        $this->at('2026-12-07T12:00:00Z');
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus(), 'an older event lists nothing again');
        self::assertCount($mailed, $this->mails('mail.contract_invoice'));
    }

    #[Test]
    public function aWholeRefundReadsRefundedAndLiftsReadOnly(): void
    {
        $this->started();
        $this->deliver($this->invoiceEvent('evt_past_due', 'transaction.past_due', '2026-10-31T09:00:00Z', 'past_due', '249000'));
        $this->at('2026-11-30T12:00:00Z');
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus());

        $refunded = Type\dict(Type\string(), Type\mixed())->coerce($this->invoiceEvent('-', '-', '2026-11-30T13:00:00Z', 'completed', '0')['data']);
        $this->paddle(['data' => [...$refunded, 'details' => ['totals' => ['grand_total' => '249000', 'balance' => '0'], 'adjusted_totals' => ['grand_total' => '0']]]]);
        $this->deliver(['event_id' => 'evt_refund', 'event_type' => 'adjustment.updated', 'occurred_at' => '2026-11-30T13:00:00Z', 'notification_id' => 'ntf_refund', 'data' => ['action' => 'refund', 'status' => 'approved', 'transaction_id' => 'txn_1']]);

        self::assertSame(['refunded', 0], $this->listedAndOwed());
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus());
    }

    #[Test]
    public function aReminderHeldForItsPdfIsDroppedOnceTheInvoiceIsPaid(): void
    {
        $this->started();
        $this->deliver($this->invoiceEvent('evt_billed', 'transaction.billed', '2026-10-01T09:00:00Z', 'billed', '249000'));
        $this->pdfGiven = false;
        $this->at('2026-10-30T12:00:00Z');

        $this->deliver($this->invoiceEvent('evt_paid', 'transaction.paid', '2026-10-30T13:00:00Z', 'paid', '0'));
        $this->pdfGiven = true;
        $this->at('2026-10-30T14:00:00Z');
        $this->at('2026-11-06T12:00:00Z');

        self::assertSame([], $this->mails('mail.contract_invoice'));
    }

    #[Test]
    public function anInvoicePaidWhileItsPdfIsFetchedSendsNoReminder(): void
    {
        $this->started();
        $this->whilePdfIsFetched = function (): void {
            $this->whilePdfIsFetched = null;
            $this->deliver($this->invoiceEvent('evt_paid', 'transaction.paid', '2026-10-30T12:00:00Z', 'paid', '0'), clear: false);
        };

        $this->at('2026-10-30T12:00:00Z');

        self::assertSame(['paid', 0], $this->listedAndOwed());
        self::assertSame([], $this->mails('mail.contract_invoice'));
    }

    #[Test]
    public function anInvoiceWhoseWebhookNeverCameIsListedDueAsIssuedAndChasedOnItsDueDate(): void
    {
        $this->started();

        self::assertSame(['due', 249000], $this->listedAndOwed());
        $this->at('2026-10-30T12:00:00Z');
        self::assertSame(['finance@ire.events'], Vec\map($this->mails('mail.contract_invoice'), static fn (array $mail): string => $mail[0]), 'the due-today email');
    }

    #[Test]
    public function theBannerNamesTheOldestListedDueNeverAnOlderCancelledOne(): void
    {
        $this->started();
        self::mockTime(new DateTimeImmutable('2026-10-05T14:00:00Z'));
        $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], ['data' => ['id' => 'txn_2', 'status' => 'billed', 'billed_at' => '2026-10-05T14:00:00Z', 'details' => ['totals' => ['grand_total' => '100000']]]]);
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '2026-10-05']));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->deliver($this->invoiceEvent('evt_1', 'transaction.billed', '2026-10-01T09:00:00Z', 'billed', '249000'));
        $this->deliver($this->invoiceEvent('evt_2', 'transaction.billed', '2026-10-05T15:00:00Z', 'billed', '100000', 'txn_2'));

        self::mockTime(new DateTimeImmutable('2026-11-10T12:00:00Z'));
        self::assertSame('2026-10-30', Type\shape(['dueOn' => Type\string()], true)->coerce($this->organisationJson('/api/orgs')['overdueInvoice'])['dueOn']);

        $this->deliver($this->invoiceEvent('evt_1_canceled', 'transaction.canceled', '2026-11-10T12:00:00Z', 'canceled', '249000'));
        self::assertSame(['owed' => 100000, 'currency' => 'USD', 'dueOn' => '2026-11-04', 'lastDay' => '2026-12-04'], $this->organisationJson('/api/orgs')['overdueInvoice']);
    }

    #[Test]
    public function readAgainFromPaddleAContractInvoiceItCancelledStopsBeingChasedAndItsReadOnlyIsLiftedOnce(): void
    {
        $this->started();
        $this->deliver($this->invoiceEvent('evt_past_due', 'transaction.past_due', '2026-10-31T09:00:00Z', 'past_due', '249000'));
        $other = $this->secondContract();
        $this->at('2026-11-30T12:00:00Z');
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus());
        self::connection()->executeStatement("UPDATE subscriptions SET status = 'read_only' WHERE organisation_id = ?", [$other->toRfc4122()]);
        $canceled = [...Type\dict(Type\string(), Type\mixed())->coerce($this->invoiceEvent('-', '-', '2026-11-30T13:00:00Z', 'canceled', '249000')['data']), 'currency_code' => 'USD'];
        $this->paddle(...Vec\fill(6, static fn (string $path): array => ['data' => [...$canceled, 'id' => Str\after_last($path, '/')]]));

        $command = self::service(ListContractInvoicesCommand::class);
        self::assertSame(0, $command(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())));
        self::em()->clear();
        self::assertSame(0, $command(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())), 'run again');

        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus());
        self::assertSame(SubscriptionStatus::Active, self::service(SubscriptionRepository::class)->findCurrentOf($other)->getStatus(), 'the second organisation, settled in the same run');
        $lifted = "SELECT from_value, to_value FROM subscription_changes WHERE kind = 'status' AND actor_label LIKE 'app:invoices:list-contract-invoices:' || ? || ':%' ORDER BY occurred_at";
        self::assertSame([['read_only', 'active']], self::connection()->fetchAllNumeric($lifted, [$this->organisation->getId()->toRfc4122()]));
        self::assertSame([['read_only', 'active']], self::connection()->fetchAllNumeric($lifted, [$other->toRfc4122()]));

        self::connection()->executeStatement("UPDATE subscriptions SET status = 'read_only' WHERE organisation_id = ?", [$this->organisation->getId()->toRfc4122()]);
        self::em()->clear();
        self::assertSame(0, $command(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())), 'a later run that has a change to make');
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus());
        self::assertSame([['read_only', 'active'], ['read_only', 'active']], self::connection()->fetchAllNumeric($lifted, [$this->organisation->getId()->toRfc4122()]));
        $mailed = Iter\count($this->mails('mail.contract_invoice'));
        $this->at('2026-12-07T12:00:00Z');
        self::assertCount($mailed, $this->mails('mail.contract_invoice'));
    }

    #[Test]
    public function theBillingContactsAreEmailedOnTheDueDateAndEvery7DaysAfterWithTheAmountPurchaseOrderAndDueDate(): void
    {
        $this->started();
        $this->deliver($this->invoiceEvent('evt_billed', 'transaction.billed', '2026-10-01T09:00:00Z', 'billed', '249000'));

        $this->at('2026-10-30T12:00:00Z');
        $this->at('2026-10-30T13:00:00Z');
        $this->deliver($this->invoiceEvent('evt_past_due', 'transaction.past_due', '2026-10-31T09:00:00Z', 'past_due', '249000'));
        $this->at('2026-11-02T12:00:00Z');
        $this->at('2026-11-06T12:00:00Z');
        $this->at('2026-11-27T12:00:00Z');

        self::assertSame([
            ['finance@ire.events', 'Your invoice for $2,490.00 is due today'],
            ['finance@ire.events', 'Your invoice for $2,490.00 is 7 days overdue'],
            ['finance@ire.events', 'Your invoice for $2,490.00 is 28 days overdue'],
        ], $this->mails('mail.contract_invoice'));
        $body = $this->mailBodies('mail.contract_invoice')[1];
        self::assertStringContainsString('After Sunday 29 November, Ìrè Events becomes read-only until it is paid. Live events keep running, whatever happens to this invoice.', $body);
        self::assertStringContainsString("Amount: $2,490.00\nPurchase order: PO-2026-0412\nDue: 30 Oct 2026", $body);
        self::assertStringContainsString('How to pay by bank transfer is on the invoice, attached.', $body);
        self::assertSame(
            [['txn_1.pdf', 'application/pdf', '%PDF-1.7 https://files.paddle.test/txn_1.pdf']],
            Vec\unique(Vec\map($this->attachments('mail.contract_invoice'), static fn (array $one): array => [$one['name'], $one['contentType'], \base64_decode($one['content'], true)])),
        );
    }

    #[Test]
    public function aPortugueseOrganisationIsBilledInTheAmountAsTheWebWritesIt(): void
    {
        $this->organisation->setLocale('pt');
        self::em()->flush();
        $this->started();
        $this->deliver($this->invoiceEvent('evt_billed', 'transaction.billed', '2026-10-01T09:00:00Z', 'billed', '2490000'));

        $this->at('2026-10-30T12:00:00Z');

        self::assertSame([['finance@ire.events', "A sua fatura de 24\u{a0}900,00\u{a0}US$ vence hoje"]], $this->mails('mail.contract_invoice'));
    }

    #[Test]
    public function withNoPdfFromPaddleTheEmailWaitsAndGoesWithItOnTheNextRunNeverWithout(): void
    {
        $this->started();
        $this->deliver($this->invoiceEvent('evt_billed', 'transaction.billed', '2026-10-01T09:00:00Z', 'billed', '249000'));
        $this->pdfGiven = false;

        $this->at('2026-10-30T12:00:00Z');
        self::assertSame([], $this->mails('mail.contract_invoice'));

        $this->pdfGiven = true;
        $this->at('2026-10-30T13:00:00Z');
        $this->at('2026-10-30T14:00:00Z');
        self::assertSame([['finance@ire.events', 'Your invoice for $2,490.00 is due today']], $this->mails('mail.contract_invoice'));
        self::assertCount(1, $this->attachments('mail.contract_invoice'));
    }

    #[Test]
    public function anEmailHeldPastItsDayGoesOnTheNextDayWithThatDaysCountAndOnlyOnce(): void
    {
        $this->started();
        $this->deliver($this->invoiceEvent('evt_billed', 'transaction.billed', '2026-10-01T09:00:00Z', 'billed', '249000'));
        $this->pdfGiven = false;

        $this->at('2026-10-30T12:00:00Z');
        $this->at('2026-10-31T03:00:00Z');
        self::assertSame([], $this->mails('mail.contract_invoice'), 'still 30 October in New York, with no PDF all day');

        $this->pdfGiven = true;
        $this->at('2026-10-31T12:00:00Z');
        $this->at('2026-11-01T12:00:00Z');
        $this->at('2026-11-06T12:00:00Z');

        self::assertSame([
            ['finance@ire.events', 'Your invoice for $2,490.00 is 1 day overdue'],
            ['finance@ire.events', 'Your invoice for $2,490.00 is 7 days overdue'],
        ], $this->mails('mail.contract_invoice'));
        self::assertCount(2, $this->attachments('mail.contract_invoice'));
    }

    #[Test]
    public function aHeldEmailIsSupersededByTheNextOneDueSoOnlyOneGoes(): void
    {
        $this->started();
        $this->deliver($this->invoiceEvent('evt_billed', 'transaction.billed', '2026-10-01T09:00:00Z', 'billed', '249000'));
        $this->pdfGiven = false;

        $this->at('2026-10-30T12:00:00Z');
        $this->at('2026-11-03T12:00:00Z');

        $this->pdfGiven = true;
        $this->at('2026-11-06T12:00:00Z');
        $this->at('2026-11-06T13:00:00Z');

        self::assertSame([['finance@ire.events', 'Your invoice for $2,490.00 is 7 days overdue']], $this->mails('mail.contract_invoice'));
    }

    #[Test]
    public function aReadOnlyEmailHeldFromDay31GoesOnDay32SayingSo(): void
    {
        $this->started();
        $this->deliver($this->invoiceEvent('evt_past_due', 'transaction.past_due', '2026-10-31T09:00:00Z', 'past_due', '249000'));
        $this->at('2026-11-27T12:00:00Z');
        $this->pdfGiven = false;

        $this->at('2026-11-30T12:00:00Z');
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus());

        $this->pdfGiven = true;
        $this->at('2026-12-01T12:00:00Z');
        $this->at('2026-12-02T12:00:00Z');

        self::assertSame([
            ['finance@ire.events', 'Your invoice for $2,490.00 is 28 days overdue'],
            ['finance@ire.events', 'Ìrè Events is read-only until your invoice is paid'],
        ], $this->mails('mail.contract_invoice'));
        self::assertStringContainsString('32 days overdue', $this->mailBodies('mail.contract_invoice')[1]);
    }

    #[Test]
    public function thirtyDaysOverdueIsReadOnlyFromTheNextDayInTheOrganisationsZoneWhileALiveEventSendsTakesRepliesAndChecksInAndPaymentRestoresIt(): void
    {
        $this->started();
        $event = $this->liveEvent();
        $guest = Type\string()->coerce(Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'POST', '/api/events/' . $event . '/guests', ['fullName' => 'Bisi Okoro', 'companions' => []])['guest'] ?? null)['id'] ?? null);
        self::mockTime(new DateTimeImmutable('2026-10-31T09:00:00Z'));
        $this->deliver($this->invoiceEvent('evt_past_due', 'transaction.past_due', '2026-10-31T09:00:00Z', 'past_due', '249000'));

        $this->as($this->owner, 'GET', '/api/orgs');
        self::assertSame(['owed' => 249000, 'currency' => 'USD', 'dueOn' => '2026-10-30', 'lastDay' => '2026-11-29'], $this->organisationJson()['overdueInvoice']);
        $member = $this->member('ana@ire.events', SeededRole::Member);
        $this->as($member, 'GET', '/api/orgs');
        self::assertNull($this->organisationJson()['overdueInvoice'], 'only billing.read is sent the banner\'s invoice');

        $this->at('2026-11-30T04:30:00Z');
        self::assertSame(SubscriptionStatus::PastDue, $this->subscription()->getStatus(), 'the last day before read-only, in New York');
        $this->at('2026-11-30T05:00:00Z');
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus());
        self::assertSame(
            ['past_due', 'read_only', 'An invoice on the contract is more than 30 days overdue.'],
            self::connection()->fetchNumeric("SELECT from_value, to_value, reason FROM subscription_changes WHERE kind = 'status' ORDER BY occurred_at DESC LIMIT 1"),
        );
        self::assertSame(['finance@ire.events', 'Ìrè Events is read-only until your invoice is paid'], Iter\last($this->mails('mail.contract_invoice')));
        $this->as($this->owner, 'POST', $this->orgPath() . '/events', $this->newEvent());
        self::assertSame(403, $this->statusCode(), 'new work waits');

        $token = Type\string()->coerce($this->as($this->owner, 'GET', '/api/events/' . $event . '/guests/' . $guest . '/link')['url'] ?? null);
        $this->client->request('POST', '/api/guest-links/reply', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => Str\after($token, '/i/') ?? self::fail('no token'), 'answer' => 'coming']));
        self::assertLessThan(300, $this->statusCode(), 'a reply: ' . Json\encode($this->last()));
        $this->as($this->owner, 'POST', '/api/events/' . $event . '/messages', ['audience' => 'all', 'message' => 'The doors are open.']);
        self::assertSame(202, $this->statusCode(), 'a send: ' . Json\encode($this->last()));
        self::mockTime(new DateTimeImmutable('2030-11-14T21:00:00Z'));
        $this->client->setServerParameter('HTTP_X_DEVICE_ID', 'door-phone-0123456789');
        $this->as($this->owner, 'POST', '/api/events/' . $event . '/check-in/arrivals', ['guestId' => $guest]);
        self::assertSame(200, $this->statusCode(), 'a check-in: ' . Json\encode($this->last()));
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus());

        $this->deliver($this->invoiceEvent('evt_paid', 'transaction.paid', '2030-11-14T21:00:30Z', 'paid', '0'));
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus());
        $this->as($this->owner, 'POST', $this->orgPath() . '/events', $this->newEvent());
        self::assertSame(201, $this->statusCode(), 'everything is back: ' . Json\encode($this->last()));
        $this->as($this->owner, 'GET', '/api/orgs');
        self::assertNull($this->organisationJson()['overdueInvoice']);
    }

    #[Test]
    public function eachStatusChangeTheRunMakesOnOneDayLandsOnTheFirstRunThatFindsItOnceAndWithAReasonTrueForIt(): void
    {
        $this->started();
        $this->at('2026-10-31T12:00:00Z');
        self::assertSame(SubscriptionStatus::PastDue, $this->subscription()->getStatus());

        self::connection()->executeStatement("UPDATE contract_invoices SET due_on = '2026-09-29'");
        $this->at('2026-10-31T13:00:00Z');
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus(), 'the same day, on the next run');
        $this->at('2026-10-31T13:30:00Z');

        self::connection()->executeStatement("UPDATE contract_invoices SET due_on = '2026-11-30'");
        $this->at('2026-10-31T14:00:00Z');
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus());

        self::assertSame([
            ['active', 'past_due', 'An invoice on the contract is past its due date.'],
            ['past_due', 'read_only', 'An invoice on the contract is more than 30 days overdue.'],
            ['read_only', 'active', 'No invoice on the contract is overdue.'],
        ], self::connection()->fetchAllNumeric("SELECT from_value, to_value, reason FROM subscription_changes WHERE kind = 'status' ORDER BY occurred_at"));
        self::assertSame(3, self::connection()->fetchOne("SELECT count(*) FROM audit_entries WHERE action = 'organisation.subscription_status_changed'"));
    }

    #[Test]
    public function thirtyDaysBeforeTheEndTheBillingContactsAndStaffAreEmailedAndATermNotRenewedReturnsToFreeWithNothingDeleted(): void
    {
        $this->started();
        $event = $this->liveEvent();

        $this->at('2027-08-31T12:00:00Z');
        $this->at('2027-09-01T12:00:00Z');
        self::assertSame([
            ['finance@ire.events', 'Ìrè Events’s Enterprise contract ends in 30 days'],
            ['support@soirely.com', 'Ìrè Events’s Enterprise contract ends in 30 days'],
        ], Vec\sort($this->mails('mail.contract_renewal')));
        self::assertStringContainsString('If it is not renewed, Ìrè Events moves to the free plan on 1 Oct 2027. Nothing is deleted.', $this->mailBodies('mail.contract_renewal')[0]);

        $this->at('2027-10-01T03:00:00Z');
        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan(), 'still 30 September in New York');
        $this->at('2027-10-01T04:00:00Z');

        $subscription = $this->subscription();
        self::assertSame(Plan::Free, $subscription->getPlan());
        self::assertNull($subscription->getPeriodEnd());
        $contract = 'app:billing:contracts:' . Type\string()->coerce(self::connection()->fetchOne('SELECT id FROM contracts')) . ':end';
        self::assertSame([$contract, 'enterprise', 'free'], self::connection()->fetchNumeric("SELECT actor_label, from_value, to_value FROM subscription_changes WHERE kind = 'plan' ORDER BY occurred_at DESC LIMIT 1"));
        self::assertSame(1, self::connection()->fetchOne('SELECT count(*) FROM contracts'));
        self::assertSame(1, self::connection()->fetchOne('SELECT count(*) FROM contract_invoices'));
        self::assertNotNull(self::em()->find(Event::class, Uuid::fromString($event)));
    }

    #[Test]
    public function aRenewalSetUpBeforeTheEndTakesOverWithNoReminderAndNoFree(): void
    {
        $this->started();
        self::mockTime(new DateTimeImmutable('2027-08-25T14:00:00Z'));
        $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], self::issued('txn_2', '249000')[4]);
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '2027-10-01', 'endsOn' => '2028-09-30']));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        $this->at('2027-09-01T12:00:00Z');
        self::assertSame([], $this->mails('mail.contract_renewal'));
        $this->at('2027-10-01T04:00:00Z');

        $subscription = $this->subscription();
        self::assertSame(Plan::Enterprise, $subscription->getPlan());
        self::assertEquals(new DateTimeImmutable('2028-10-01T04:00:00Z'), $subscription->getPeriodEnd());
        self::assertSame(0, self::connection()->fetchOne("SELECT count(*) FROM subscription_changes WHERE kind = 'plan' AND to_value = 'free'"));
    }

    #[Test]
    public function aChangeSavedDuringTheTermReplacesItSoTheRenewalReminderGoesOnce(): void
    {
        $this->started();
        self::mockTime(new DateTimeImmutable('2027-02-01T14:00:00Z'));
        $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], self::issued('txn_2', '30000')[4]);
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '2027-02-01', 'billingContacts' => ['finance@ire.events', 'ap@ire.events']]));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();

        self::assertSame(1, self::connection()->fetchOne('SELECT count(*) FROM contracts WHERE ended_at IS NULL'));

        $this->at('2027-09-01T12:00:00Z');
        $this->at('2027-09-02T12:00:00Z');
        self::assertSame([
            ['ap@ire.events', 'Ìrè Events’s Enterprise contract ends in 30 days'],
            ['finance@ire.events', 'Ìrè Events’s Enterprise contract ends in 30 days'],
            ['support@soirely.com', 'Ìrè Events’s Enterprise contract ends in 30 days'],
        ], Vec\sort($this->mails('mail.contract_renewal')));
        self::assertSame(2, self::connection()->fetchOne('SELECT count(*) FROM contract_invoices'));
    }

    #[Test]
    public function aChangeSavedAfterTheRenewalReminderWithTheSameLastDayDoesNotSendItAgain(): void
    {
        $this->started();
        $this->at('2027-09-01T12:00:00Z');
        self::assertCount(2, $this->mails('mail.contract_renewal'));

        self::mockTime(new DateTimeImmutable('2027-09-02T14:00:00Z'));
        $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], self::issued('txn_2', '30000')[4]);
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '2027-09-02', 'billingContacts' => ['finance@ire.events', 'ap@ire.events']]));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();

        $this->at('2027-09-02T15:00:00Z');
        $this->at('2027-09-03T12:00:00Z');
        self::assertSame(1, self::connection()->fetchOne('SELECT count(*) FROM contracts WHERE ended_at IS NULL'));
        self::assertSame([
            ['finance@ire.events', 'Ìrè Events’s Enterprise contract ends in 30 days'],
            ['support@soirely.com', 'Ìrè Events’s Enterprise contract ends in 30 days'],
        ], Vec\sort($this->mails('mail.contract_renewal')));
    }

    #[Test]
    public function aFutureContractLeavesFreesCreditsUntilItsFirstDayAndThenGivesEnterprisesOnce(): void
    {
        $included = self::service(IncludedCredits::class);
        $included->bringUpToDate();
        $this->paddle(...self::issued('txn_1', '249000'));
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form());
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([['included', 50]], $this->credits());

        $this->at('2026-10-01T04:05:00Z');
        $this->at('2026-10-01T05:05:00Z');
        $included->bringUpToDate();
        self::assertSame([['included', 50], ['lapsed', -50], ['included', 3000]], $this->credits());

        self::mockTime(new DateTimeImmutable('2026-10-30T14:00:00Z'));
        $included->bringUpToDate();
        self::assertCount(3, $this->credits(), 'the month Free had begun gives nothing');
        self::mockTime(new DateTimeImmutable('2026-11-01T04:00:00Z'));
        $included->bringUpToDate();
        self::assertSame([['lapsed', -3000], ['included', 3000]], Vec\slice($this->credits(), 3));
    }

    /** The save and the hourly run can both reach a contract on its first day. */
    #[Test]
    public function aContractStartedByARunThatReadItBeforeItStartedIsStartedOnce(): void
    {
        self::service(IncludedCredits::class)->bringUpToDate();
        $this->paddle(...self::issued('txn_1', '249000'));
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form());
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->at('2026-10-01T04:05:00Z');
        $started = $this->termStarted();

        self::connection()->executeStatement("UPDATE subscriptions SET plan = 'free' WHERE organisation_id = ?", [$this->organisation->getId()->toRfc4122()]);
        self::connection()->executeStatement('UPDATE contracts SET started_at = NULL');
        self::assertSame(Plan::Free, $this->subscription()->getPlan());
        $contract = self::em()->getRepository(Contract::class)->findOneBy([]) ?? self::fail('no contract');
        self::assertNull($contract->getStartedAt());
        self::connection()->executeStatement("UPDATE subscriptions SET plan = 'enterprise' WHERE organisation_id = ?", [$this->organisation->getId()->toRfc4122()]);
        self::connection()->executeStatement('UPDATE contracts SET started_at = ?', [$started['startedAt']]);

        self::mockTime(new DateTimeImmutable('2026-10-01T05:05:00Z'));
        self::service(ContractTerms::class)->start($contract);

        self::assertSame($started, $this->termStarted());
        self::assertSame([['included', 50], ['lapsed', -50], ['included', 3000]], $started['credits']);
    }

    #[Test]
    public function aContractSignedTheDayAnotherEndedTakesOverTheMonthFreeStartedAtTheSameMoment(): void
    {
        $included = self::service(IncludedCredits::class);
        $this->started();
        $this->at('2027-10-01T04:00:00Z');
        $included->bringUpToDate();
        $before = $this->credits();
        self::assertSame(['included', 50], Iter\last($before));

        self::mockTime(new DateTimeImmutable('2027-10-01T14:00:00Z'));
        $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], self::issued('txn_2', '249000')[4]);
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '2027-10-01', 'endsOn' => '2028-09-30']));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan());
        $included->bringUpToDate();
        self::assertSame([...$before, ['lapsed', -50], ['included', 3000]], $this->credits());

        self::mockTime(new DateTimeImmutable('2027-11-01T04:00:00Z'));
        $included->bringUpToDate();
        self::assertSame([...$before, ['lapsed', -50], ['included', 3000], ['lapsed', -3000], ['included', 3000]], $this->credits());
    }

    /** @return array{startedAt: string, history: list<list<mixed>>, credits: list<array{0: string, 1: int}>} */
    private function termStarted(): array
    {
        return [
            'startedAt' => Type\string()->coerce(self::connection()->fetchOne('SELECT started_at FROM contracts')),
            'history' => self::connection()->fetchAllNumeric('SELECT kind, from_value, to_value, occurred_at FROM subscription_changes ORDER BY id'),
            'credits' => $this->credits(),
        ];
    }

    /** @return list<array{0: string, 1: int}> */
    private function credits(): array
    {
        return Type\vec(Type\shape([0 => Type\string(), 1 => Type\int()]))->coerce(self::connection()->fetchAllNumeric('SELECT kind, credits FROM credit_ledger_entries ORDER BY id'));
    }

    /** @return iterable<string, array{Plan, bool}> */
    public static function purchasesWhileReadOnly(): iterable
    {
        yield 'Solo, the payment first' => [Plan::Solo, true];
        yield 'Solo, the subscription first' => [Plan::Solo, false];
        yield 'Agency, the payment first' => [Plan::Agency, true];
        yield 'Agency, the subscription first' => [Plan::Agency, false];
    }

    #[Test]
    #[DataProvider('purchasesWhileReadOnly')]
    public function aPlanBoughtAfterAnOverdueContractEndedIsActiveInEitherOrderAndStaysSoThroughBothRunsAndAReplay(Plan $plan, bool $paymentFirst): void
    {
        $this->freeAndReadOnly();
        $subscribed = $this->planEvent($plan);
        $paid = $this->planPayment('evt_plan_paid', $plan);
        [$first, $second] = $paymentFirst ? [$paid, $subscribed] : [$subscribed, $paid];

        $this->deliver($first);
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus(), 'one of the two is not enough');
        $this->deliver($second);

        $this->assertActiveOn($plan);
        $this->as($this->owner, 'POST', $this->orgPath() . '/events', $this->newEvent());
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'GET', '/api/orgs');
        self::assertNull($this->organisationJson()['overdueInvoice'], 'the contract\'s banner says it becomes read-only, and it does not');

        $sent = $this->paddle();
        $this->at('2027-10-02T13:05:00Z');
        $this->assertActiveOn($plan);
        $this->endReadOnly();
        $this->assertActiveOn($plan);
        self::assertSame([], $sent->value, 'Paddle is asked nothing, and to cancel nothing');

        $history = self::connection()->fetchAllAssociative('SELECT * FROM subscription_changes ORDER BY id');
        $this->deliver($first);
        $this->deliver($second);
        $this->assertActiveOn($plan);
        self::assertSame($history, self::connection()->fetchAllAssociative('SELECT * FROM subscription_changes ORDER BY id'));
    }

    #[Test]
    public function theCleanupKeepsASubscriptionPaddleWasPaidForThoughItsPaymentWasNeverHeardAndTheLatePaymentChangesNothing(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planEvent(Plan::Solo));
        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus());
        $payment = $this->planPayment('evt_plan_paid', Plan::Solo);
        $sent = $this->paddle(['data' => $this->planEvent(Plan::Solo)['data']], ['data' => [$payment['data']]]);

        $this->endReadOnly();

        self::assertSame(['GET /subscriptions/sub_new', 'GET /transactions?subscription_id=sub_new&status=paid,completed&per_page=30'], Vec\map($sent->value, static fn (array $asked): string => $asked[0]));
        $this->assertActiveOn(Plan::Solo);
        $this->deliver($payment);
        $this->assertActiveOn(Plan::Solo);
    }

    #[Test]
    public function theCleanupBetweenAPaymentAndItsSubscriptionLeavesFreeAloneAndTheSubscriptionStillActivatesIt(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planPayment('evt_plan_paid', Plan::Solo));
        $sent = $this->paddle();

        $this->endReadOnly();

        self::assertSame([], $sent->value);
        self::assertSame([Plan::Free, SubscriptionStatus::ReadOnly], [$this->subscription()->getPlan(), $this->subscription()->getStatus()]);
        $this->deliver($this->planEvent(Plan::Solo));
        $this->assertActiveOn(Plan::Solo);
    }

    #[Test]
    public function aRestoreThatFailsInTheDatabaseLeavesTheOrganisationsAfterItToBeSettledInTheSameRun(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planEvent(Plan::Solo));
        $other = self::service(OrganisationFounder::class)->found(self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), 'Àṣẹ Studio', 'US', 'America/New_York')->getId();
        self::em()->flush();
        self::connection()->executeStatement("UPDATE subscriptions SET plan = 'solo', status = 'read_only', source = 'paddle', external_ref = 'sub_other', read_only_since = '2026-11-30 05:00:00' WHERE organisation_id = ?", [$other->toRfc4122()]);
        self::em()->clear();
        $paid = ['data' => [$this->planPayment('evt_plan_paid', Plan::Solo)['data']]];
        $held = ['data' => $this->planEvent(Plan::Solo)['data']];
        $this->paddle($held, $paid, $paid, $held);
        $before = self::service(BeforeStatement::class);
        $before->statement = 'INSERT INTO subscription_changes';
        $failed = false;
        $before->happens = static function () use (&$failed): never {
            $failed = true;
            throw new RuntimeException('The database went away.');
        };

        $this->endReadOnly();

        self::assertTrue($failed, 'the first restore failed');
        $statuses = Vec\sort(self::connection()->fetchFirstColumn('SELECT status FROM subscriptions'));
        self::assertSame(['active', 'read_only'], $statuses, 'one failed, and the one after it was restored');
    }

    #[Test]
    public function aSubscriptionPaidOnceWhoseRenewalThenFailedIsPastDueFromTheCleanupAndNotCancelled(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planEvent(Plan::Solo));
        $held = $this->planEvent(Plan::Solo)['data'];
        self::assertIsArray($held);
        $this->paddle(['data' => ['status' => 'past_due', ...Dict\diff_by_key($held, ['status' => true])]], ['data' => [$this->planPayment('evt_plan_paid', Plan::Solo)['data']]]);

        $this->endReadOnly();

        self::assertSame([Plan::Solo, SubscriptionStatus::PastDue], [$this->subscription()->getPlan(), $this->subscription()->getStatus()]);
        self::assertEquals(new DateTimeImmutable('2027-10-03T03:59:00Z'), $this->subscription()->getPastDueSince());
    }

    #[Test]
    public function aMonthAfterThePurchaseTheCleanupCancelsAPlanWhoseOnlyTransactionsAreOldRefundedOrFree(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planEvent(Plan::Solo));
        $old = ['origin' => 'web', 'status' => 'completed', 'payments' => [['status' => 'captured', 'captured_at' => '2026-10-02T12:00:00Z']]];
        $refunded = ['origin' => 'web', 'status' => 'completed', 'billed_at' => '2027-10-02T12:00:00Z', 'details' => ['totals' => ['grand_total' => '1200'], 'adjusted_totals' => ['grand_total' => '0']]];
        $methodSaved = ['origin' => 'subscription_payment_method_change', 'status' => 'completed', 'billed_at' => '2027-10-02T12:00:00Z'];
        $held = $this->planEvent(Plan::Solo)['data'];
        self::assertIsArray($held);
        $transactions = ['data' => [$old, $refunded, $methodSaved]];
        $sent = $this->paddle(['data' => $held], $transactions, ['data' => $held], $transactions, ['data' => ['status' => 'canceled', ...Dict\diff_by_key($held, ['status' => true])]]);

        $this->endReadOnly();
        self::assertCount(2, $sent->value, 'bought the day before, it is only asked about');

        $this->endReadOnly('2027-11-02T03:59:00Z');
        self::assertSame('POST /subscriptions/sub_new/cancel', $sent->value[4][0]);
        self::assertSame([Plan::Free, SubscriptionStatus::ReadOnly, null], [$this->subscription()->getPlan(), $this->subscription()->getStatus(), $this->subscription()->getExternalRef()], 'the contract\'s invoice is still owed');
    }

    /** @return iterable<string, array{Plan}> */
    public static function plansBought(): iterable
    {
        yield 'Solo' => [Plan::Solo];
        yield 'Agency' => [Plan::Agency];
    }

    #[Test]
    #[DataProvider('plansBought')]
    public function payingTheContractsInvoiceDuringAnUnpaidCheckoutRestoresFreeAndThePlanStartsWithItsOwnPayment(Plan $plan): void
    {
        $this->freeAndReadOnly();
        self::service(IncludedCredits::class)->bringUpToDate();
        $credits = $this->credits();
        $months = $this->creditMonths();
        $this->deliver($this->planEvent($plan));
        $this->assertHeld(SubscriptionStatus::ReadOnly);

        $paid = $this->invoiceEvent('evt_contract_paid', 'transaction.paid', '2027-10-02T12:00:40Z', 'paid', '0');
        $this->deliver($paid);
        $this->deliver($paid);
        $this->deliver($this->planEvent($plan, 'evt_plan_updated', 'subscription.updated', '2027-10-02T12:00:50Z'));

        $this->assertHeld(SubscriptionStatus::Active);
        self::assertSame(['Paid', 0], [Str\capitalize((string) $this->listedAndOwed()[0]), $this->listedAndOwed()[1]]);
        self::assertSame([$credits, $months], [$this->credits(), $this->creditMonths()]);
        $this->as($this->owner, 'GET', $this->orgPath() . '/billing/plan');
        self::assertSame(['free', 'active', null], [$this->last()['plan'] ?? null, $this->last()['status'] ?? null, $this->last()['periodEnd'] ?? null]);
        self::assertNull($this->organisationJson('/api/orgs')['overdueInvoice']);
        self::assertSame(Plan::Free, self::service(Entitlements::class)->of($this->organisation->getId())->terms->plan);

        $this->deliver($this->planPayment('evt_plan_paid', $plan));

        $this->assertActiveOn($plan);
        self::assertNull($this->subscription()->getUnconfirmedPurchase());
        self::assertSame($plan, self::service(Entitlements::class)->of($this->organisation->getId())->terms->plan);
        self::assertCount(Iter\count($months) + 1, $this->creditMonths(), 'the plan opens one month of its own');
        self::assertSame(201, $this->savedEvent());
    }

    #[Test]
    public function aCheckoutThatFailsOrIsAbandonedAfterTheInvoiceIsPaidLeavesFreeWithItsAccess(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planEvent(Plan::Solo));
        $this->deliver($this->invoiceEvent('evt_contract_paid', 'transaction.paid', '2027-10-02T12:00:40Z', 'paid', '0'));
        $held = $this->planEvent(Plan::Solo)['data'];
        self::assertIsArray($held);
        $cancelled = ['status' => 'canceled', ...Dict\diff_by_key($held, ['status' => true])];
        $sent = $this->paddle(['data' => $held], ['data' => []], ['data' => $held], ['data' => []], ['data' => $cancelled]);

        $this->endReadOnly();
        $this->assertHeld(SubscriptionStatus::Active);

        $this->endReadOnly('2027-11-02T03:59:00Z');
        self::assertSame('POST /subscriptions/sub_new/cancel', $sent->value[4][0]);
        $this->deliver(['data' => $cancelled, ...Dict\diff_by_key($this->planEvent(Plan::Solo, 'evt_plan_ended', 'subscription.canceled', '2027-11-02T04:00:00Z'), ['data' => true])]);

        $subscription = $this->subscription();
        self::assertSame([Plan::Free, SubscriptionStatus::Active, null, null], [$subscription->getPlan(), $subscription->getStatus(), $subscription->getExternalRef(), $subscription->getUnconfirmedPurchase()]);
        self::assertSame(201, $this->savedEvent());
    }

    #[Test]
    public function aCheckoutPaddleEndsWhileTheInvoiceIsStillDueLeavesReadOnly(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planEvent(Plan::Solo));
        $ended = $this->planEvent(Plan::Solo, 'evt_plan_ended', 'subscription.canceled', '2027-10-02T12:00:30Z');
        $held = $ended['data'];
        self::assertIsArray($held);
        $cancelled = ['status' => 'canceled', ...Dict\diff_by_key($held, ['status' => true])];

        foreach (['evt_plan_ended', 'evt_plan_ended_updated'] as $id) {
            $this->deliver(['event_id' => $id, 'data' => $cancelled, ...Dict\diff_by_key($ended, ['event_id' => true, 'data' => true])]);
            self::assertSame([Plan::Free, SubscriptionStatus::ReadOnly], [$this->subscription()->getPlan(), $this->subscription()->getStatus()], $id);
            self::assertSame(403, $this->savedEvent(), $id);
        }
    }

    #[Test]
    public function withTwoInvoicesOverdueDuringAnUnpaidCheckoutOnlyTheLastPaymentRestoresAccess(): void
    {
        $this->freeAndReadOnly();
        self::connection()->executeStatement("INSERT INTO contract_invoices (id, contract_id, provider_ref, total, owed, currency, issued_at, due_on, created_at, updated_at) SELECT gen_random_uuid(), contract_id, 'txn_2', total, owed, currency, issued_at, due_on, created_at, updated_at FROM contract_invoices");
        $this->deliver($this->invoiceEvent('evt_second_due', 'transaction.billed', '2027-10-02T12:00:05Z', 'billed', '249000', 'txn_2'));
        $this->deliver($this->planEvent(Plan::Solo));

        $this->deliver($this->invoiceEvent('evt_first_paid', 'transaction.paid', '2027-10-02T12:00:30Z', 'paid', '0'));
        $this->assertHeld(SubscriptionStatus::ReadOnly);
        self::assertSame(403, $this->savedEvent());
        self::assertNotNull($this->organisationJson('/api/orgs')['overdueInvoice']);

        $this->deliver($this->invoiceEvent('evt_second_paid', 'transaction.paid', '2027-10-02T12:00:40Z', 'paid', '0', 'txn_2'));
        $this->assertHeld(SubscriptionStatus::Active);
        self::assertSame(201, $this->savedEvent());
    }

    #[Test]
    public function aPaymentOlderThanTheLastWordOfThePurchaseStillStartsThePlan(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planEvent(Plan::Solo));
        $this->deliver($this->planEvent(Plan::Solo, 'evt_plan_updated', 'subscription.updated', '2027-10-02T12:00:30Z'));

        $this->deliver($this->planPayment('evt_plan_paid', Plan::Solo));

        $this->assertActiveOn(Plan::Solo);
    }

    #[Test]
    public function whileItsPaymentIsUnconfirmedASecondCheckoutIsRefusedAndTheReconciliationReportsNothing(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planEvent(Plan::Solo));
        $this->as($this->owner, 'POST', $this->orgPath() . '/billing/checkout', ['plan' => 'agency', 'interval' => 'month']);
        self::assertSame([409, 'https://soirely.com/errors/plan_change_unavailable'], [$this->statusCode(), $this->last()['type'] ?? null]);

        $this->paddle(['data' => $this->planEvent(Plan::Solo)['data']], ['data' => [], 'meta' => ['pagination' => ['next' => null, 'has_more' => false]]]);
        $output = new BufferedOutput();
        self::service(ReconcileCommand::class)(new SymfonyStyle(new ArrayInput([]), $output));
        self::assertStringContainsString('0 differences', $output->fetch());
    }

    #[Test]
    public function aContractThatStartsOverAnUnpaidPurchaseHasItCancelledAndItsLatePaymentChangesNothing(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planEvent(Plan::Solo));
        $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], self::issued('txn_2', '249000')[4]);
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '2027-10-02', 'endsOn' => '2028-10-01']));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();

        self::assertSame([Plan::Enterprise, null], [$this->subscription()->getPlan(), $this->subscription()->getUnconfirmedPurchase()]);
        self::assertSame(['sub_new'], self::connection()->fetchFirstColumn('SELECT subscription_ref FROM contract_card_cancels'));
        $this->deliver($this->planPayment('evt_plan_paid', Plan::Solo));
        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan());
    }

    #[Test]
    public function aPaymentOfTheOtherInvoiceHandledAtTheSameMomentStillLiftsReadOnly(): void
    {
        $this->freeAndReadOnly();
        self::connection()->executeStatement("INSERT INTO contract_invoices (id, contract_id, provider_ref, total, owed, currency, issued_at, due_on, created_at, updated_at) SELECT gen_random_uuid(), contract_id, 'txn_2', total, owed, currency, issued_at, due_on, created_at, updated_at FROM contract_invoices");
        $this->deliver($this->invoiceEvent('evt_second_due', 'transaction.billed', '2027-10-02T12:00:05Z', 'billed', '249000', 'txn_2'));
        $otherPaid = false;
        $before = self::service(BeforeStatement::class);
        $before->statement = 'SELECT t0.id AS id_1, t0.plan AS';
        $before->ending = ' FOR UPDATE';
        $before->happens = static function () use (&$otherPaid): void {
            $otherPaid = 1 === self::connection()->executeStatement("UPDATE invoices SET status = 'paid' WHERE provider_ref = 'txn_2' AND status = 'due'");
        };

        $this->deliver($this->invoiceEvent('evt_first_paid', 'transaction.paid', '2027-10-02T12:00:30Z', 'paid', '0'));

        self::assertTrue($otherPaid, 'the other payment was stored while this one waited for the subscription');
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus());
    }

    /** @return iterable<string, array{bool}> */
    public static function invoicesDuringACheckout(): iterable
    {
        yield 'the invoice still due' => [false];
        yield 'the invoice paid' => [true];
    }

    #[Test]
    #[DataProvider('invoicesDuringACheckout')]
    public function joiningAnAccountWhileAPurchaseIsUnpaidWaitsForItsPaymentAndPaddleIsToldOnce(bool $invoicePaid): void
    {
        $here = $this->heldBesideAPayingAccount($invoicePaid);
        $own = $this->accountOf($this->organisation->getId());

        $this->as($this->owner, 'POST', '/api/orgs/' . $here->toRfc4122() . '/billing/account/organisations', ['organisationId' => $this->organisation->getId()->toRfc4122()]);
        self::assertSame([201, ['kind' => 'joinsOpen']], [$this->statusCode(), $this->last()['line'] ?? null]);
        $sent = $this->paddle();
        self::assertSame(0, self::service(BillingAccountMoves::class)->carryOutDue());
        self::assertSame([[], $own], [$sent->value, $this->accountOf($this->organisation->getId())]);

        $this->deliver($this->planPayment('evt_plan_paid', Plan::Solo));
        $this->assertActiveOn(Plan::Solo);
        $sent = $this->paddle(['data' => [['id' => 'add_1', 'country_code' => 'US']]], ['data' => []]);
        self::assertSame(0, self::service(BillingAccountMoves::class)->carryOutDue());
        self::service(BillingAccountMoves::class)->carryOutDue();
        self::assertSame(['PATCH /subscriptions/sub_new'], Vec\filter(Vec\map($sent->value, static fn (array $asked): string => $asked[0]), static fn (string $asked): bool => Str\starts_with($asked, 'PATCH')));
        self::assertSame($own, $this->accountOf($this->organisation->getId()), 'until its renewal');

        self::mockTime(new DateTimeImmutable('2027-11-02T12:00:00Z'));
        self::assertSame(1, self::service(BillingAccountMoves::class)->carryOutDue());
        self::assertSame($this->accountOf($here), $this->accountOf($this->organisation->getId()));
    }

    #[Test]
    public function aJoinWaitingOnAPurchaseThatEndsUnpaidIsCarriedOutThoughTheInvoiceIsStillDue(): void
    {
        $here = $this->heldBesideAPayingAccount(false);
        $this->as($this->owner, 'POST', '/api/orgs/' . $here->toRfc4122() . '/billing/account/organisations', ['organisationId' => $this->organisation->getId()->toRfc4122()]);
        $this->endPurchase();
        $sent = $this->paddle();

        self::assertSame(0, self::service(BillingAccountMoves::class)->carryOutDue());
        self::assertSame(1, self::service(BillingAccountMoves::class)->carryOutDue());

        self::assertSame([], $sent->value);
        self::assertSame($this->accountOf($here), $this->accountOf($this->organisation->getId()));
    }

    #[Test]
    #[DataProvider('invoicesDuringACheckout')]
    public function payingSeparatelyWhileAPurchaseIsUnpaidIsNotOfferedAndIsRefusedUntilItEnds(bool $invoicePaid): void
    {
        $here = $this->heldBesideAPayingAccount($invoicePaid);
        $shared = $this->accountOf($here);
        self::connection()->executeStatement('UPDATE subscriptions SET billing_account_id = ? WHERE organisation_id = ?', [$shared, $this->organisation->getId()->toRfc4122()]);
        self::em()->clear();
        $path = '/api/orgs/' . $here->toRfc4122() . '/billing/account/organisations';
        $leave = $path . '/' . $this->organisation->getId()->toRfc4122() . '/leave';
        $offered = fn (): array => Vec\sort(Vec\map(
            Type\shape(['organisations' => Type\vec(Type\shape(['action' => Type\nullable(Type\string())], true))], true)->coerce($this->as($this->owner, 'GET', $path))['organisations'],
            static fn (array $row): string => $row['action'] ?? 'none',
        ));

        self::assertSame(['none', 'paySeparately'], $offered());
        $this->as($this->owner, 'POST', $leave);
        self::assertSame([409, 'https://soirely.com/errors/plan_change_unavailable'], [$this->statusCode(), $this->last()['type'] ?? null]);
        self::assertSame($shared, $this->accountOf($this->organisation->getId()));

        $this->endPurchase();
        self::assertSame(['paySeparately', 'paySeparately'], $offered());
        $this->as($this->owner, 'POST', $leave);
        self::assertSame(200, $this->statusCode());
        self::assertNotSame($shared, $this->accountOf($this->organisation->getId()));
    }

    #[Test]
    public function payingSeparatelyIsRefusedWhenThePurchaseIsPaidJustBeforeTheLock(): void
    {
        $here = $this->heldBesideAPayingAccount(true);
        $shared = $this->accountOf($here);
        $organisation = $this->organisation->getId()->toRfc4122();
        self::connection()->executeStatement('UPDATE subscriptions SET billing_account_id = ? WHERE organisation_id = ?', [$shared, $organisation]);
        self::em()->clear();
        $sent = $this->paddle();
        $paid = false;
        $before = self::service(BeforeStatement::class);
        $before->statement = 'SELECT t0.id AS id_1, t0.plan AS';
        $before->ending = ' FOR UPDATE';
        $before->happens = static function () use (&$paid, $organisation): void {
            $paid = 1 === self::connection()->executeStatement("UPDATE subscriptions SET plan = 'solo', unconfirmed_purchase = NULL WHERE organisation_id = ? AND plan = 'free'", [$organisation]);
        };

        $this->as($this->owner, 'POST', '/api/orgs/' . $here->toRfc4122() . '/billing/account/organisations/' . $organisation . '/leave');

        self::assertTrue($paid, 'the payment was stored between the plan being read and the lock');
        self::assertSame([409, 'https://soirely.com/errors/plan_change_unavailable'], [$this->statusCode(), $this->last()['type'] ?? null]);
        self::assertSame([$shared, []], [$this->accountOf($this->organisation->getId()), $sent->value]);
    }

    #[Test]
    public function aPurchasePaddleEndedUnheardIsReportedAndForgottenByTheCleanupWithoutCancellingItAgain(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planEvent(Plan::Solo));
        $held = $this->planEvent(Plan::Solo)['data'];
        self::assertIsArray($held);
        $cancelled = ['data' => ['status' => 'canceled', ...Dict\diff_by_key($held, ['status' => true])]];
        $sent = $this->paddle($cancelled, ['data' => [], 'meta' => ['pagination' => ['next' => null, 'has_more' => false]]], $cancelled);
        $output = new BufferedOutput();
        self::service(ReconcileCommand::class)(new SymfonyStyle(new ArrayInput([]), $output));
        self::assertStringContainsString('1 differences', $output->fetch());

        $this->endReadOnly();

        self::assertSame('GET /subscriptions/sub_new', $sent->value[2][0]);
        self::assertCount(3, $sent->value);
        $subscription = $this->subscription();
        self::assertSame([Plan::Free, SubscriptionStatus::ReadOnly, null, null], [$subscription->getPlan(), $subscription->getStatus(), $subscription->getExternalRef(), $subscription->getUnconfirmedPurchase()]);
    }

    #[Test]
    public function staffCannotSetAPlanByHandOverAnUnpaidPurchaseUntilItEnds(): void
    {
        $this->freeAndReadOnly();
        $this->deliver($this->planEvent(Plan::Solo));
        $set = fn (): array => self::service(PlanChanger::class)->change($this->subscription()->getOrganisation(), Plan::Enterprise, 'Ada at Soirely', 'Signed the order form');

        try {
            $set();
            self::fail('It was set over the purchase.');
        } catch (RuntimeException $refused) {
            self::assertStringContainsString('waiting for its first payment', $refused->getMessage());
        }

        $this->assertHeld(SubscriptionStatus::ReadOnly);
        $this->endPurchase();
        $set();
        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan());
    }

    /** @return Uuid another organisation of the same owner, whose account has a payment method */
    private function heldBesideAPayingAccount(bool $invoicePaid): Uuid
    {
        $this->freeAndReadOnly();
        $here = self::service(OrganisationFounder::class)->found(self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), 'Àṣẹ Studio', 'US', 'America/New_York')->getId();
        self::em()->flush();
        self::connection()->executeStatement("UPDATE billing_accounts SET payment_method_type = 'card', provider_customer_ref = 'ctm_here' WHERE id = ?", [$this->accountOf($here)]);
        self::em()->clear();
        $this->deliver($this->planEvent(Plan::Solo));

        if ($invoicePaid) {
            $this->deliver($this->invoiceEvent('evt_contract_paid', 'transaction.paid', '2027-10-02T12:00:15Z', 'paid', '0'));
        }

        $this->assertHeld($invoicePaid ? SubscriptionStatus::Active : SubscriptionStatus::ReadOnly);

        return $here;
    }

    private function endPurchase(): void
    {
        $ended = $this->planEvent(Plan::Solo, 'evt_plan_ended', 'subscription.canceled', '2027-10-02T12:00:30Z');
        $held = $ended['data'];
        self::assertIsArray($held);
        $this->deliver(['data' => ['status' => 'canceled', ...Dict\diff_by_key($held, ['status' => true])], ...Dict\diff_by_key($ended, ['data' => true])]);
        self::assertNull($this->subscription()->getUnconfirmedPurchase());
    }

    private function accountOf(Uuid $organisation): string
    {
        return Type\string()->coerce(self::connection()->fetchOne('SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?', [$organisation->toRfc4122()]));
    }

    private function assertHeld(SubscriptionStatus $status): void
    {
        $subscription = $this->subscription();
        self::assertSame([Plan::Free, $status, 'sub_new'], [$subscription->getPlan(), $subscription->getStatus(), $subscription->getExternalRef()]);
        self::assertNotNull($subscription->getUnconfirmedPurchase());
    }

    private function savedEvent(): int
    {
        $this->as($this->owner, 'POST', $this->orgPath() . '/events', $this->newEvent());

        return $this->statusCode();
    }

    /** @return list<list<mixed>> */
    private function creditMonths(): array
    {
        return self::connection()->fetchAllNumeric('SELECT period_start, period_end, amount, used FROM included_credit_grants ORDER BY period_start, id');
    }

    #[Test]
    public function anEndedContractsOrganisationSaysWhetherPlansAreSoldToWhoeverReadsBilling(): void
    {
        $this->freeAndReadOnly();
        $owners = $this->organisationJson('/api/orgs');
        self::assertNotNull($owners['overdueInvoice']);
        self::assertSame(false, Type\shape(['invoiced' => Type\bool()], true)->coerce($owners['subscription'])['invoiced']);
        self::assertTrue($owners['plansSold']);

        $member = $this->member('ana@ire.events', SeededRole::Member);
        $this->as($member, 'GET', '/api/orgs');
        self::assertNull($this->organisationJson()['plansSold'], 'only billing.read is sent it');

        $this->subscription()->getBillingAccount()->setCountryCode('CU');
        self::em()->flush();
        self::assertFalse($this->organisationJson('/api/orgs')['plansSold']);
    }

    #[Test]
    public function onlyThePlansOwnPaymentEndsReadOnly(): void
    {
        $this->freeAndReadOnly();
        $steps = [
            'its own payment unconfirmed' => $this->planEvent(Plan::Solo),
            'a payment for an older subscription' => $this->planPayment('evt_older', Plan::Solo, 'sub_older'),
            'a payment that names no subscription' => $this->planPayment('evt_unmatched', Plan::Solo, null),
            'a payment method saved at no charge' => $this->planPayment('evt_method', Plan::Solo, origin: 'subscription_payment_method_change'),
            'the subscription sent again' => $this->planEvent(Plan::Solo, 'evt_plan_updated', 'subscription.updated', '2027-10-02T12:00:30Z'),
        ];

        foreach ($steps as $after => $event) {
            $this->deliver($event);
            self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus(), $after);
            $this->as($this->owner, 'POST', $this->orgPath() . '/events', $this->newEvent());
            self::assertSame(403, $this->statusCode(), $after);
        }

        $this->deliver($this->planPayment('evt_plan_paid', Plan::Solo));
        $this->assertActiveOn(Plan::Solo);
    }

    #[Test]
    public function aPaymentHandledWhileItsSubscriptionIsBeingStoredStillEndsReadOnly(): void
    {
        $this->freeAndReadOnly();
        $linked = false;
        $before = self::service(BeforeStatement::class);
        $before->statement = 'SELECT t0.id AS id_1, t0.confirmed_at AS confirmed_at_2, t0.refusal';
        $before->happens = static function () use (&$linked): void {
            $linked = 1 === self::connection()->executeStatement("UPDATE subscriptions SET plan = 'solo', source = 'paddle', external_ref = 'sub_new'");
        };

        $this->deliver($this->planPayment('evt_plan_paid', Plan::Solo));

        self::assertTrue($linked, 'the subscription was stored between the payment\'s lookup and its lock');
        self::assertSame(SubscriptionStatus::Active, $this->subscription()->getStatus());
    }

    /** @return iterable<string, array{Plan, string, string, string}> */
    public static function plansAndLocales(): iterable
    {
        yield 'Solo, en' => [Plan::Solo, 'en', 'Your invoice for $2,490.00 is 35 days overdue', 'read-only'];
        yield 'Agency, es' => [Plan::Agency, 'es', 'lleva 35 días de retraso', 'solo lectura'];
        yield 'Solo, fr' => [Plan::Solo, 'fr', 'a 35 jours de retard', 'lecture seule'];
        yield 'Agency, pt' => [Plan::Agency, 'pt', 'está 35 dias em atraso', 'só de leitura'];
    }

    #[Test]
    #[DataProvider('plansAndLocales')]
    public function onceAPaidPlanRestoresAccessEachContactGetsThePlainOverdueEmailOnce(Plan $plan, string $locale, string $subject, string $readOnlyWords): void
    {
        $this->readOnlyAfterAShortTerm($locale);
        $this->buy($plan);

        $this->at('2027-12-04T12:00:00Z');
        $this->at('2027-12-04T13:00:00Z');

        $mails = Vec\slice($this->mails('mail.contract_invoice'), 2);
        self::assertSame(['accounts@client.test', 'finance@ire.events'], Vec\sort(Vec\map($mails, static fn (array $mail): string => $mail[0])));

        foreach (Vec\slice($this->mailBodies('mail.contract_invoice'), 2) as $at => $body) {
            self::assertStringContainsString($subject, $mails[$at][1]);
            self::assertStringNotContainsString($readOnlyWords, $mails[$at][1] . $body);
            self::assertStringContainsString(self::service(TranslatorInterface::class)->trans('contract.howToPay', [], 'emails', $locale), $body);
        }

        self::assertCount(4, $this->attachments('mail.contract_invoice'));
        self::assertSame([$plan, SubscriptionStatus::Active], [$this->subscription()->getPlan(), $this->subscription()->getStatus()]);
    }

    /** @return iterable<string, array{string, string, string, int}> */
    public static function daysThePdfComesBack(): iterable
    {
        yield 'day 36' => ['2027-12-05T12:00:00Z', '36 days', '2027-12-10T12:00:00Z', 6];
        yield 'day 42' => ['2027-12-11T12:00:00Z', '42 days', '2027-12-11T12:30:00Z', 4];
    }

    #[Test]
    #[DataProvider('daysThePdfComesBack')]
    public function aReminderHeldAcrossThePurchaseGoesPlainWithItsPdfAndTheNextIsStillDueOnDay42(string $pdfBack, string $overdue, string $nothingNew, int $byDay42): void
    {
        $this->readOnlyAfterAShortTerm();
        $this->pdfGiven = false;
        $this->at('2027-12-04T12:00:00Z');
        $this->buy(Plan::Solo);
        self::assertCount(2, $this->mails('mail.contract_invoice'), 'the purchase sends nothing');

        $this->pdfGiven = true;
        $this->at($pdfBack);
        $held = Vec\slice($this->mails('mail.contract_invoice'), 2);
        self::assertCount(2, $held);
        self::assertStringContainsString($overdue, $held[0][1]);

        $this->at($nothingNew);
        self::assertCount(4, $this->mails('mail.contract_invoice'));
        $this->at('2027-12-11T13:00:00Z');
        self::assertCount($byDay42, $this->mails('mail.contract_invoice'));
        self::assertStringContainsString('42 days', Iter\last($this->mails('mail.contract_invoice'))[1] ?? '');
    }

    #[Test]
    public function aPlanWhosePaymentIsUnconfirmedLeavesTheReadOnlyEmail(): void
    {
        $this->readOnlyAfterAShortTerm();
        $this->deliver(self::inDecember($this->planEvent(Plan::Solo)));

        $this->at('2027-12-04T12:00:00Z');

        self::assertSame(SubscriptionStatus::ReadOnly, $this->subscription()->getStatus());
        self::assertSame('Ìrè Events is read-only until your invoice is paid', $this->mails('mail.contract_invoice')[2][1]);
    }

    #[Test]
    public function aPaidPlanReadOnlyForItsOwnFailedPaymentIsNotSaidToBeSoForTheInvoice(): void
    {
        $this->readOnlyAfterAShortTerm();
        $this->buy(Plan::Solo);
        self::connection()->executeStatement("UPDATE subscriptions SET status = 'read_only', read_only_since = '2027-12-03 12:00:00'");

        $this->at('2027-12-04T12:00:00Z');

        self::assertSame('Your invoice for $2,490.00 is 35 days overdue', $this->mails('mail.contract_invoice')[2][1]);
    }

    #[Test]
    public function aPlanPaidForWhileThePdfIsFetchedGetsThePlainEmail(): void
    {
        $this->readOnlyAfterAShortTerm();
        $this->whilePdfIsFetched = function (): void {
            $this->whilePdfIsFetched = null;
            // Written past the entity manager, as the webhook's own process does.
            self::connection()->executeStatement("UPDATE subscriptions SET plan = 'solo', status = 'active', source = 'paddle', external_ref = 'sub_new', read_only_since = NULL, period_start = '2027-12-02 12:00:00'");
        };

        $this->at('2027-12-04T12:00:00Z');

        self::assertSame('Your invoice for $2,490.00 is 35 days overdue', $this->mails('mail.contract_invoice')[2][1]);
    }

    #[Test]
    public function aPlanBoughtBeforeDay31GetsNoEmailOnDay31AndNoWarningOfReadOnly(): void
    {
        $this->shortTerm();
        $this->at('2027-11-02T12:00:00Z');
        $sent = Iter\count($this->mails('mail.contract_invoice'));
        $this->deliver(self::inDecember($this->planEvent(Plan::Solo)));
        $this->deliver(self::inDecember($this->planPayment('evt_plan_paid', Plan::Solo)));

        $this->at('2027-11-27T12:00:00Z');
        $this->at('2027-11-30T12:00:00Z');

        self::assertCount($sent + 2, $this->mails('mail.contract_invoice'));
        self::assertStringNotContainsString('read-only', Iter\last($this->mailBodies('mail.contract_invoice')) ?? '');
        self::assertStringContainsString('28 days', Iter\last($this->mails('mail.contract_invoice'))[1] ?? '');
    }

    /** @return iterable<string, array{string, string, list<string>}> */
    public static function firstDaysAfterTheInvoiceIsDue(): iterable
    {
        yield 'before day 31' => ['2027-11-18', 'Friday 19 November', ['2027-10-27', '2027-11-03', '2027-11-10', '2027-11-17']];
        yield 'after day 31' => ['2027-12-01', 'Tuesday 30 November', ['2027-10-27', '2027-11-03', '2027-11-10', '2027-11-17', '2027-11-24']];
    }

    /** @param list<string> $reminders */
    #[Test]
    #[DataProvider('firstDaysAfterTheInvoiceIsDue')]
    public function aCardPlanWhoseContractIsStillToStartIsWarnedOfReadOnlyAndToldItIsSoOnlyOnceTheTermHasStarted(string $startsOn, string $lastDay, array $reminders): void
    {
        self::mockTime(new DateTimeImmutable('2027-10-02T12:01:00Z'));
        $this->deliver($this->planEvent(Plan::Solo));
        $this->deliver($this->planPayment('evt_plan_paid', Plan::Solo));
        self::mockTime(new DateTimeImmutable('2027-10-05T14:00:00Z'));
        $this->paddle(...Type\vec(Type\mixed())->coerce(Json\decode(Str\replace(Json\encode(self::issued('txn_1', '249000')), self::SIGNED, '2027-10-05T14:00:00Z'))));
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => $startsOn, 'endsOn' => '2028-10-31', 'paymentTerms' => 'net_15']));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        foreach ($reminders as $sent => $day) {
            $this->at($day . 'T12:00:00Z');
            self::assertCount($sent + 1, $this->mails('mail.contract_invoice'));
            self::assertStringContainsString('days overdue', $this->mails('mail.contract_invoice')[$sent][1]);
            self::assertStringContainsString('After ' . $lastDay . ', Ìrè Events becomes read-only until it is paid.', $this->mailBodies('mail.contract_invoice')[$sent]);
        }

        self::assertSame([Plan::Solo, SubscriptionStatus::Active], [$this->subscription()->getPlan(), $this->subscription()->getStatus()]);

        $this->at('2027-11-20T12:00:00Z');
        $this->at('2027-12-01T12:00:00Z');

        self::assertSame([Plan::Enterprise, SubscriptionStatus::ReadOnly], [$this->subscription()->getPlan(), $this->subscription()->getStatus()]);
        self::assertSame('Ìrè Events is read-only until your invoice is paid', Iter\last($this->mails('mail.contract_invoice'))[1] ?? '');
    }

    /** Due on 30 October 2027 and ended the day after, to two billing contacts. */
    private function shortTerm(string $locale = 'en'): void
    {
        $this->organisation->setLocale($locale);
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2027-09-30T14:00:00Z'));
        $this->paddle(...Type\vec(Type\mixed())->coerce(Json\decode(Str\replace(Json\encode(self::issued('txn_1', '249000')), self::SIGNED, '2027-09-30T14:00:00Z'))));
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['startsOn' => '2027-10-01', 'endsOn' => '2027-10-31', 'billingContacts' => ['finance@ire.events', 'accounts@client.test']]));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-10-01T12:00:00Z');
    }

    private function readOnlyAfterAShortTerm(string $locale = 'en'): void
    {
        $this->shortTerm($locale);
        $this->at('2027-11-30T12:00:00Z');
        self::assertSame([Plan::Free, SubscriptionStatus::ReadOnly], [$this->subscription()->getPlan(), $this->subscription()->getStatus()]);
        self::assertCount(2, $this->mails('mail.contract_invoice'), 'the read-only email of day 31');
    }

    private function buy(Plan $plan): void
    {
        $this->deliver(self::inDecember($this->planEvent($plan)));
        $this->deliver(self::inDecember($this->planPayment('evt_plan_paid', $plan)));
        self::assertSame([$plan, SubscriptionStatus::Active], [$this->subscription()->getPlan(), $this->subscription()->getStatus()]);
    }

    /**
     * @param array<string, mixed> $event
     *
     * @return array<string, mixed>
     */
    private static function inDecember(array $event): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce(Json\decode(Str\replace_every(Json\encode($event), ['2027-10-02' => '2027-12-02', '2027-11-02' => '2028-01-02'])));
    }

    /** An Enterprise invoice more than 30 days overdue, and the term ended with it unpaid. */
    private function freeAndReadOnly(): void
    {
        $this->started();
        $this->at('2026-11-30T05:00:00Z');
        $this->at('2027-10-02T12:00:00Z');
        self::assertSame([Plan::Free, SubscriptionStatus::ReadOnly], [$this->subscription()->getPlan(), $this->subscription()->getStatus()]);
        self::assertEquals(new DateTimeImmutable('2026-11-30T05:00:00Z'), $this->subscription()->getReadOnlySince());
        $this->as($this->owner, 'POST', $this->orgPath() . '/events', $this->newEvent());
        self::assertSame(403, $this->statusCode());
    }

    private function endReadOnly(string $at = '2027-10-03T03:59:00Z'): void
    {
        self::mockTime(new DateTimeImmutable($at));
        $command = self::service(EndReadOnlyCommand::class);
        self::assertSame(0, $command(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())));
        self::em()->clear();
    }

    private function assertActiveOn(Plan $plan): void
    {
        $subscription = $this->subscription();
        self::assertSame([$plan, SubscriptionStatus::Active, 'sub_new'], [$subscription->getPlan(), $subscription->getStatus(), $subscription->getExternalRef()]);
        self::assertNull($subscription->getReadOnlySince());
        self::assertEquals(new DateTimeImmutable('2027-11-02T12:00:00Z'), $subscription->getPeriodEnd());
    }

    /** @return array<string, mixed> */
    private function planEvent(Plan $plan, string $id = 'evt_plan', string $type = 'subscription.created', string $occurredAt = '2027-10-02T12:00:10Z'): array
    {
        return [
            'event_id' => $id,
            'event_type' => $type,
            'occurred_at' => $occurredAt,
            'notification_id' => 'ntf_' . $id,
            'data' => [
                'id' => 'sub_new',
                'status' => 'active',
                'customer_id' => 'ctm_1',
                'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => $plan->value],
                'current_billing_period' => ['starts_at' => '2027-10-02T12:00:00Z', 'ends_at' => '2027-11-02T12:00:00Z'],
                'billing_cycle' => ['interval' => 'month', 'frequency' => 1],
            ],
        ];
    }

    /** @return array<string, mixed> */
    private function planPayment(string $id, Plan $plan, ?string $subscriptionRef = 'sub_new', string $origin = 'web'): array
    {
        return [
            'event_id' => $id,
            'event_type' => 'transaction.completed',
            'occurred_at' => '2027-10-02T12:00:20Z',
            'notification_id' => 'ntf_' . $id,
            'data' => [
                'id' => 'txn_' . $id,
                'status' => 'completed',
                'invoice_number' => 'SOI-' . $id,
                'billed_at' => '2027-10-02T12:00:05Z',
                'updated_at' => '2027-10-02T12:00:20Z',
                'currency_code' => 'USD',
                'origin' => $origin,
                'subscription_id' => $subscriptionRef,
                'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => $plan->value],
                'details' => ['totals' => ['grand_total' => '1200']],
                'payments' => [['status' => 'captured', 'amount' => '1200', 'captured_at' => '2027-10-02T12:00:05Z', 'method_details' => ['type' => 'paypal']]],
            ],
        ];
    }

    private function started(): void
    {
        $this->paddle(...self::issued('txn_1', '249000'));
        $this->as($this->staff, 'POST', $this->contractsPath(), $this->form(['purchaseOrder' => 'PO-2026-0412']));
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->at('2026-10-01T12:00:00Z');
        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan());
    }

    /** A second organisation on its own contract, invoiced as txn_2. */
    private function secondContract(): Uuid
    {
        $other = self::service(OrganisationFounder::class)->found(self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), 'Àṣẹ Studio', 'US', 'America/New_York')->getId();
        self::em()->flush();
        [, , , , $invoice] = self::issued('txn_2', '249000');
        $this->paddle(['data' => []], ['data' => ['id' => 'ctm_2']], ['data' => []], ['data' => ['id' => 'add_2']], $invoice);
        $this->as($this->staff, 'POST', '/api/support/organisations/' . $other->toRfc4122() . '/contracts', $this->form());
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return $other;
    }

    /** @return list<mixed> Paddle issues `$ref` and answers with a total that is not a number */
    private static function unreadable(string $ref): array
    {
        [$a, $b, $c, $d, $issued] = self::issued($ref, '249000');
        $data = Type\dict(Type\string(), Type\mixed())->coerce(Type\shape(['data' => Type\mixed()])->coerce($issued)['data']);

        return [$a, $b, $c, $d, ['data' => [...$data, 'details' => ['totals' => ['grand_total' => 'not a number']]]]];
    }

    /**
     * A save Paddle answered 5xx, for the organisation's first contract unless it already has a customer in Paddle.
     *
     * @param array<string, mixed> $with
     *
     * @return string the save's contract id, as sent to Paddle in `custom_data`
     */
    private function unansweredSave(array $with = [], ?string $key = null): string
    {
        $known = 0 < Type\int()->coerce(self::connection()->fetchOne('SELECT count(*) FROM contracts'));
        $sent = $this->paddle(...[
            ...($known ? [['data' => [['id' => 'add_1', 'country_code' => 'US']]]] : Vec\take(self::issued('txn_1', '249000'), 4)),
            new MockResponse('{}', ['http_code' => 500]),
        ]);
        $body = $this->as($this->staff, 'POST', $this->contractsPath(), $this->form($with), $key);
        self::assertSame(500, $this->statusCode(), Json\encode($body));
        $posted = Type\shape(['custom_data' => Type\shape(['contract_id' => Type\string()], true)], true)->coerce(Iter\last($sent->value)[1] ?? null);
        self::assertSame($this->openSave(), $posted['custom_data']['contract_id']);

        return $posted['custom_data']['contract_id'];
    }

    private function openSave(): string
    {
        return Type\string()->coerce(self::connection()->fetchOne('SELECT id FROM contract_saves WHERE settled_at IS NULL'));
    }

    /** @return array<string, mixed> a contract's invoice as Paddle lists it */
    private static function transaction(string $ref, string $status, string $contractId): array
    {
        return ['id' => $ref, 'status' => $status, 'collection_mode' => 'manual', 'custom_data' => ['organisation_id' => 'an organisation', 'contract_id' => $contractId]];
    }

    private function assertNothingSaved(): void
    {
        self::assertSame(0, self::connection()->fetchOne('SELECT count(*) FROM contracts'));
        self::assertSame(0, self::connection()->fetchOne('SELECT count(*) FROM contract_invoices'));
        self::assertSame(0, self::connection()->fetchOne("SELECT count(*) FROM audit_entries WHERE action = 'organisation.contract_set_up'"));
        self::assertSame(Plan::Free, $this->subscription()->getPlan());
    }

    /** @return list<mixed> */
    private static function issued(string $ref, string $total, string $currency = 'USD'): array
    {
        return [
            ['data' => []],
            ['data' => ['id' => 'ctm_1']],
            ['data' => []],
            ['data' => ['id' => 'add_1']],
            ['data' => ['id' => $ref, 'status' => 'billed', 'invoice_number' => 'SOI-' . $ref, 'billed_at' => self::SIGNED, 'updated_at' => self::SIGNED, 'currency_code' => $currency, 'custom_data' => ['contract_id' => 'a contract'], 'details' => ['totals' => ['grand_total' => $total]]]],
        ];
    }

    /**
     * @param array<string, mixed> $with
     *
     * @return array<string, mixed>
     */
    private function form(array $with = []): array
    {
        return [
            'startsOn' => '2026-10-01',
            'endsOn' => '2027-09-30',
            'price' => '2,490',
            'discount' => null,
            'discountReason' => null,
            'paymentTerms' => 'net_30',
            'purchaseOrder' => null,
            'billingContacts' => ['finance@ire.events'],
            'reason' => 'Renewal signed by Folake Adeyemi.',
            ...$with,
        ];
    }

    private function at(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        $this->runContracts();
    }

    private function grant(string ...$flags): void
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::fail('no kernel'))->find('app:support:grant'));
        $tester->execute(['email' => 'ana@soirely.test', 'permission' => 'billing', ...Dict\from_keys($flags, static fn (): bool => true)]);
        $tester->assertCommandIsSuccessful();
        self::em()->clear();
    }

    private function runContracts(): void
    {
        $command = self::service(RunContractsCommand::class);
        self::assertSame(0, $command(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())));
        self::em()->clear();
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

    /** @return list<array{name: string, contentType: string, content: string}> */
    private function attachments(string $type): array
    {
        return Vec\map(
            Type\vec(Type\string())->coerce(self::connection()->fetchFirstColumn('SELECT payload::text FROM scheduled_notifications WHERE type = ? ORDER BY created_at, id', [$type])),
            static fn (string $payload): array => Type\shape(['name' => Type\string(), 'contentType' => Type\string(), 'content' => Type\string()])->coerce(Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($payload))['attachment'] ?? null),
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

    /** @return array<string, mixed> */
    private function invoiceEvent(string $id, string $type, string $occurredAt, string $status, string $balance, string $ref = 'txn_1'): array
    {
        return [
            'event_id' => $id,
            'event_type' => $type,
            'occurred_at' => $occurredAt,
            'notification_id' => 'ntf_' . $id,
            'data' => [
                'id' => $ref,
                'status' => $status,
                'invoice_number' => 'SOI-' . $ref,
                'billed_at' => self::SIGNED,
                'updated_at' => $occurredAt,
                'currency_code' => 'USD',
                'origin' => 'api',
                'subscription_id' => null,
                'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'contract_id' => Type\string()->coerce(self::connection()->fetchOne('SELECT id FROM contracts ORDER BY created_at LIMIT 1'))],
                'details' => ['totals' => ['grand_total' => '249000', 'balance' => $balance]],
                'payments' => '0' === $balance ? [[
                    'status' => 'captured',
                    'amount' => '249000',
                    'captured_at' => $occurredAt,
                    'method_details' => ['type' => 'wire_transfer'],
                ]] : [],
            ],
        ];
    }

    /** @return array{0: ?string, 1: int} txn_1 as the list has it, and what its contract says is owed */
    private function listedAndOwed(): array
    {
        return Type\shape([Type\nullable(Type\string()), Type\int()])->coerce(self::connection()->fetchNumeric("SELECT l.status, c.owed FROM contract_invoices c JOIN invoices l ON l.provider_ref = c.provider_ref WHERE c.provider_ref = 'txn_1'"));
    }

    /** @param array<string, mixed> $event */
    private function deliver(array $event, bool $clear = true): void
    {
        $body = Json\encode($event);
        $at = Clock\now()->getTimestamp();
        $this->client->request('POST', '/api/webhooks/paddle', server: ['HTTP_PADDLE_SIGNATURE' => 'ts=' . $at . ';h1=' . \hash_hmac('sha256', $at . ':' . $body, self::SECRET)], content: $body);

        self::assertResponseStatusCodeSame(200);

        if ($clear) {
            self::em()->clear();
        }
    }

    /** @return Ref<list<array{0: string, 1: mixed}>> what was asked of Paddle from now on; the answers queue after any left */
    private function paddle(mixed ...$answers): Ref
    {
        /** @var Ref<list<array{0: string, 1: mixed}>> $sent */
        $sent = new Ref([]);
        $this->sent = $sent;
        $this->answers->value = [...$this->answers->value, ...Vec\values($answers)];

        if ($this->paddleSet) {
            return $sent;
        }

        $this->paddleSet = true;
        $answers = $this->answers;
        $http = new MockHttpClient(function (string $method, string $url, array $options) use ($answers): MockResponse {
            $body = Type\optional(Type\string())->coerce($options['body'] ?? '');
            $path = Str\strip_prefix($url, 'https://paddle.test');

            if (Str\ends_with($path, '/invoice')) {
                return $this->pdfGiven ? new MockResponse(Json\encode(['data' => ['url' => 'https://files.paddle.test/' . Str\split($path, '/')[2] . '.pdf']])) : new MockResponse('', ['http_code' => 404]);
            }

            if (Str\starts_with($url, 'https://files.paddle.test/')) {
                if (null !== $this->whilePdfIsFetched) {
                    ($this->whilePdfIsFetched)();
                }

                return new MockResponse('%PDF-1.7 ' . $url);
            }

            $this->sent->value[] = [$method . ' ' . $path, '' === $body ? null : Json\decode($body)];
            $answer = \array_shift($answers->value) ?? self::fail('Paddle was asked once more than expected.');

            if ($answer instanceof Closure) {
                $answer = $answer($path);
            }

            return $answer instanceof MockResponse ? $answer : new MockResponse(Json\encode($answer));
        });
        self::getContainer()->set(PaddleApi::class, new PaddleApi($http, self::em(), self::service(PaddleSubscriptions::class), self::service(PaddleInvoices::class), self::service(ClockInterface::class), 'https://paddle.test', 'test-key'));

        return $sent;
    }

    private function liveEvent(): string
    {
        $body = $this->as($this->owner, 'POST', $this->orgPath() . '/events', $this->newEvent());
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    /** @return array<string, string> */
    private function newEvent(): array
    {
        return ['name' => "Amara & Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'America/New_York', 'currency' => 'USD'];
    }

    private function member(string $address, SeededRole $as): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Kemi Olatunji', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $role = Type\instance_of(Role::class)->coerce(self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation->getId(), 'seededAs' => $as]));
        self::service(MembershipMachine::class)->join($organisation, $user, $role, MembershipStatus::Active, MembershipChannel::Invitation, $user);
        self::em()->flush();

        return $user;
    }

    /** @return array<string, mixed> */
    private function organisationJson(?string $readFirst = null): array
    {
        if (null !== $readFirst) {
            $this->as($this->owner, 'GET', $readFirst);
        }

        $organisations = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->last()['organisations'] ?? null);

        return Iter\first(Vec\filter($organisations, fn (array $one): bool => $one['id'] === $this->organisation->getId()->toRfc4122())) ?? self::fail('not a member');
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, string>
     */
    private function violations(array $body): array
    {
        return Dict\from_entries(Vec\map(
            Type\vec(Type\shape(['propertyPath' => Type\string(), 'message' => Type\string()], true))->coerce($body['violations'] ?? null),
            static fn (array $violation): array => [$violation['propertyPath'], $violation['message']],
        ));
    }

    private function contractFormPath(): string
    {
        return '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/contract';
    }

    private function contractsPath(): string
    {
        return '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/contracts';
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
    private function as(User $user, string $method, string $path, mixed $body = null, ?string $key = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $saves = 'POST' === $method && Str\ends_with($path, '/contracts');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            ...($saves ? ['HTTP_IDEMPOTENCY_KEY' => $key ?? Uuid::v4()->toRfc4122()] : []),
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
