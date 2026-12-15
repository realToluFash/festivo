<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Contract\Command\RunContractsCommand;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\Refund\Command\SettleRefundsCommand;
use App\Domain\Billing\Refund\RefundSettlements;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Entity\SupportGrant;
use App\Entity\User;
use App\Enum\BillingInterval;
use App\Enum\Plan;
use App\Enum\SubscriptionSource;
use App\Enum\SubscriptionStatus;
use App\Enum\SupportPermission;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OffersEnterpriseTrials;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\Persistence\ManagerRegistry;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Clock\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Uid\Uuid;

/** sc-170199: a contract's term starting cancels the organisation's card subscription at once and refunds the days it covers, and that subscription's events change nothing after. */
final class ContractCardCancelTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OffersEnterpriseTrials;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';
    /** @mago-expect lint:no-literal-password */
    private const string SECRET = 'test-paddle-webhook-secret';
    private const string REFUSAL = 'This transaction has a chargeback in progress and cannot be refunded.';

    /** New York's 1 to 30 January, and its 31st to 27 February. */
    private const array JANUARY = ['2027-01-01T05:00:00Z', '2027-01-31T05:00:00Z'];
    private const array FEBRUARY = ['2027-01-31T05:00:00Z', '2027-02-28T05:00:00Z'];

    private User $owner;
    private User $staff;
    private Organisation $organisation;

    /** @var array<string, list<MockResponse>> Paddle's next answers to `METHOD /path`, ahead of the defaults */
    private array $answers = [];

    /** @var list<array{string, mixed}> */
    private array $asked = [];

    private int $adjustments = 0;

    /** @var list<array<string, mixed>> the refunds Paddle holds when the settling run reads them */
    private array $held = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-01-20T12:00:00Z'));
        self::getContainer()->set(PaddleApi::class, new PaddleApi(
            new MockHttpClient($this->paddle(...)),
            self::em(),
            self::service(PaddleSubscriptions::class),
            self::service(PaddleInvoices::class),
            self::service(ClockInterface::class),
            'https://paddle.test',
            'test-key',
        ));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Funmi Adeyemi', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'US', 'America/New_York');
        $this->staff = self::service(UserRegistrar::class)->register('ana@soirely.test', 'Ana Lima', self::PASSWORD)->user;
        self::onboard($this->staff, withOrganisation: false);
        self::em()->persist(new SupportGrant($this->staff, SupportPermission::Billing));
        self::em()->flush();
    }

    #[Test]
    public function aTermStartingOnItsFirstDayCancelsAMonthlyCardAtOnceAndRefundsTheDaysItCovers(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY);
        $this->saveContract('2027-01-21');
        self::assertSame([], $this->cancelsAsked(), 'still 20 January in New York');

        $this->at('2027-01-21T05:00:00Z');

        self::assertSame([['POST /subscriptions/sub_1/cancel', ['effective_from' => 'immediately']]], $this->cancelsAsked());
        self::assertSame([['txn_jan', 'partial', '8300']], $this->refundsAsked(), '10 of 30 days of US$249');
        self::assertSame([['txn_jan', 8300, 'requested']], $this->refunds());
        $subscription = $this->subscription();
        self::assertSame([Plan::Enterprise, SubscriptionSource::Invoice], [$subscription->getPlan(), $subscription->getSource()]);
        self::assertSame([
            ['organisation.card_cancelled', 'Ana Lima', ['contract' => [null, $this->contractId()], 'subscription' => [null, 'sub_1']]],
            ['organisation.refund_requested', 'Ana Lima', null],
        ], Vec\map($this->audits(), static fn (array $one): array => [$one[0], $one[1], 'organisation.card_cancelled' === $one[0] ? $one[2] : null]));
        self::assertSame(['83.00 USD', 'SOI-jan', $this->contractId(), 'sub_1'], self::changed(Iter\last($this->audits())[2] ?? []));

        $this->at('2027-01-21T06:00:00Z');
        self::assertCount(1, $this->cancelsAsked(), 'confirmed, so not asked again');
        self::assertCount(1, $this->refundsAsked(), 'asked once');
    }

    #[Test]
    public function aTermStartedAtSaveCancelsTheCardAndRefundsWithinTheSave(): void
    {
        self::mockTime(new DateTimeImmutable('2027-01-21T15:00:00Z'));
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY);

        $this->saveContract('2027-01-21');

        self::assertCount(1, $this->cancelsAsked());
        self::assertSame([['txn_jan', 'partial', '8300']], $this->refundsAsked());
        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan());
    }

    #[Test]
    public function aYearlyCardIsRefundedTheDaysOfItsYearTheTermCovers(): void
    {
        $this->onCard(BillingInterval::Year);
        $this->paid('year', 249000, ['2026-07-01T04:00:00Z', '2027-07-01T04:00:00Z'], 'year');
        $this->saveContract('2027-01-21');

        $this->at('2027-01-21T05:00:00Z');

        self::assertSame([['txn_year', 'partial', '109833']], $this->refundsAsked(), '161 of 365 days of US$2,490, rounded half away from zero');
    }

    #[Test]
    public function aPeriodWhosePaymentFailedRefundsNothing(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY, status: 'past_due');
        $this->saveContract('2027-01-21');

        $this->at('2027-01-21T05:00:00Z');

        self::assertCount(1, $this->cancelsAsked());
        self::assertSame([], $this->refundsAsked());
    }

    #[Test]
    public function aRenewalPaddleChargedAfterTheTermStartedIsRefundedInFull(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->saveContract('2027-01-21');
        $this->at('2027-01-21T05:00:00Z');

        $this->paid('feb', 24900, self::FEBRUARY, status: 'past_due', at: '2027-01-31T05:00:00Z');
        self::assertSame('cancelled', $this->invoiceRow('feb')['status']);
        $this->paid('feb', 24900, self::FEBRUARY, status: 'canceled', at: '2027-01-31T05:03:00Z');
        $this->paid('feb', 24900, self::FEBRUARY, at: '2027-01-31T05:02:00Z');
        $this->paid('feb', 24900, self::FEBRUARY, status: 'past_due', at: '2027-01-31T05:04:00Z');
        self::assertSame('paid', $this->invoiceRow('feb')['status']);
        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan());
        $this->at('2027-01-31T06:00:00Z');

        self::assertSame([['txn_feb', 'full', null]], $this->refundsAsked());
    }

    #[Test]
    public function aFailedPaymentOfTheCancelledCardIsListedButCannotBePaid(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY, status: 'past_due');
        $this->paid('already-due', 24900, self::FEBRUARY, status: 'billed');
        $this->saveContract('2027-01-31');
        $this->at('2027-01-31T05:00:00Z');

        $this->paid('feb', 24900, self::FEBRUARY, status: 'past_due', at: '2027-01-31T05:01:00Z');
        $row = $this->invoiceRow('feb');
        self::assertSame(['SOI-feb', 'cancelled'], [$row['number'], $row['status']]);
        self::assertSame('cancelled', $this->invoiceRow('already-due')['status']);
        self::assertSame('failed', $this->invoiceRow('jan')['status']);
        self::assertSame('cancelled', $this->invoiceRow('feb', forStaff: true)['status']);
        foreach (['open', 'paid'] as $filter) {
            $ids = Vec\map($this->invoiceRows($filter), static fn (array $invoice): mixed => $invoice['id']);
            self::assertNotContains($row['id'], $ids);
        }

        $problem = $this->requestAs($this->owner, 'POST', $this->invoicePath() . '/' . Type\string()->coerce($row['id']) . '/pay', 409);
        self::assertSame('This invoice cannot be paid here.', $problem['detail']);

        $this->paid('feb', 24900, self::FEBRUARY, status: 'past_due', at: '2027-01-31T05:02:00Z');
        $this->paid('feb', 24900, self::FEBRUARY, status: 'billed', at: '2027-01-31T05:03:00Z', event: 'transaction.payment_failed');
        $this->paid('feb', 24900, self::FEBRUARY, status: 'canceled', at: '2027-01-31T05:04:00Z');
        self::assertSame('cancelled', $this->invoiceRow('feb')['status']);
    }

    #[Test]
    public function aFailedRenewalOfACardWithoutAContractCanStillBePaid(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('feb', 24900, self::FEBRUARY, status: 'past_due', at: '2027-01-31T05:00:00Z');

        $row = $this->invoiceRow('feb');
        self::assertSame('failed', $row['status']);
        $checkout = $this->requestAs($this->owner, 'POST', $this->invoicePath() . '/' . Type\string()->coerce($row['id']) . '/pay', 200);
        self::assertSame(['transactionId' => 'txn_feb'], $checkout['checkout']);
    }

    #[Test]
    public function theCancelledSubscriptionsEventsLeaveTheOrganisationOnEnterprisePaidByInvoice(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->saveContract('2027-01-21');
        $this->at('2027-01-21T05:00:00Z');
        $before = $this->subscription();
        $held = [$before->getPlan(), $before->getSource(), $before->getStatus(), $before->getPeriodStart(), $before->getPeriodEnd()];

        $this->deliver(['event_id' => 'evt_cancelled', 'event_type' => 'subscription.canceled', 'occurred_at' => '2027-01-21T05:00:05Z', 'data' => self::subscriptionData('canceled')]);
        $this->deliver(['event_id' => 'evt_updated', 'event_type' => 'subscription.updated', 'occurred_at' => '2027-01-22T05:00:00Z', 'data' => self::subscriptionData('active')]);
        $this->deliver(['event_id' => 'evt_due', 'event_type' => 'subscription.past_due', 'occurred_at' => '2027-01-23T05:00:00Z', 'data' => self::subscriptionData('past_due')]);
        $this->paid('feb', 24900, self::FEBRUARY, status: 'past_due', at: '2027-01-31T05:00:00Z');

        $after = $this->subscription();
        self::assertEquals($held, [$after->getPlan(), $after->getSource(), $after->getStatus(), $after->getPeriodStart(), $after->getPeriodEnd()]);
        self::assertSame([Plan::Enterprise, SubscriptionSource::Invoice, SubscriptionStatus::Active], [$after->getPlan(), $after->getSource(), $after->getStatus()]);
        self::assertSame('cancelled', $this->invoiceRow('feb')['status']);
    }

    #[Test]
    #[TestWith([SubscriptionStatus::PastDue])]
    #[TestWith([SubscriptionStatus::ReadOnly])]
    public function aCardPastDueOrReadOnlyGivesWayToTheContractsPaidInvoiceWhenTheTermStarts(SubscriptionStatus $card): void
    {
        $this->onCard(BillingInterval::Month);
        $this->saveContract('2027-01-21');
        $this->deliver(['event_id' => 'evt_c_paid', 'event_type' => 'transaction.completed', 'occurred_at' => '2027-01-20T13:00:00Z', 'data' => ['id' => 'txn_c', 'status' => 'completed', 'invoice_number' => 'SOI-txn_c', 'billed_at' => '2027-01-20T12:00:00Z', 'updated_at' => '2027-01-20T13:00:00Z', 'currency_code' => 'USD', 'origin' => 'api', 'subscription_id' => null, 'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'contract_id' => $this->contractId()], 'details' => ['totals' => ['grand_total' => '249000', 'balance' => '0']]]]);
        $subscription = $this->subscription();
        $subscription->changeStatus($card, new DateTimeImmutable('2027-01-20T14:00:00Z'));
        self::em()->flush();
        self::em()->clear();

        $this->at('2027-01-21T05:00:00Z');
        $this->deliver(['event_id' => 'evt_cancelled', 'event_type' => 'subscription.canceled', 'occurred_at' => '2027-01-21T05:00:05Z', 'data' => self::subscriptionData('canceled')]);
        $this->at('2027-02-10T05:00:00Z');

        self::assertSame([Plan::Enterprise, SubscriptionSource::Invoice, SubscriptionStatus::Active], [$this->subscription()->getPlan(), $this->subscription()->getSource(), $this->subscription()->getStatus()]);
    }

    #[Test]
    public function aCancelPaddleRefusesIsAskedAgainEachRunAndStaffAreEmailedOnceAfter24Hours(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY);
        $this->saveContract('2027-01-21');
        $refused = self::refused(400, ['type' => 'request_error', 'code' => 'subscription_locked_pending_changes', 'detail' => 'Subscription is locked.']);
        $this->answers['POST /subscriptions/sub_1/cancel'] = [$refused, $refused, $refused, $refused];

        $this->at('2027-01-21T05:00:00Z');
        self::assertSame(Plan::Enterprise, $this->subscription()->getPlan(), 'the term starts all the same');
        $this->at('2027-01-21T06:00:00Z');
        self::assertCount(2, $this->cancelsAsked());
        self::assertSame([], $this->refundsAsked(), 'nothing refunded until the cancel is confirmed');
        self::assertSame([], $this->staffMails());

        $this->at('2027-01-22T05:00:00Z');
        $this->at('2027-01-22T06:00:00Z');
        self::assertCount(4, $this->cancelsAsked());
        self::assertCount(1, $this->staffMails(), 'once, 24 hours after the term started');
        self::assertSame('Cancel Ìrè Events’s card subscription in Paddle', $this->staffMails()[0][0]);
        self::assertStringContainsString('sub_1', $this->staffMails()[0][1]);
        self::assertStringContainsString('Subscription is locked.', $this->staffMails()[0][1], 'Paddle\'s own reason');

        $this->at('2027-01-22T07:00:00Z');
        self::assertCount(5, $this->cancelsAsked());
        self::assertSame([['txn_jan', 'partial', '8300']], $this->refundsAsked(), 'asked once it is confirmed');
        self::assertCount(1, $this->staffMails());
    }

    #[Test]
    public function aRefundPaddleRefusesIsEmailedToStaffOnceAndNotAskedAgain(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY);
        $this->saveContract('2027-01-21');
        $this->answers['POST /adjustments'] = [self::refused(400, ['type' => 'request_error', 'code' => 'transaction_adjustment_not_allowed', 'detail' => self::REFUSAL])];

        $this->at('2027-01-21T05:00:00Z');
        $this->at('2027-01-21T06:00:00Z');

        self::assertCount(1, $this->refundsAsked());
        self::assertSame([['txn_jan', 8300, 'unmade']], $this->refunds());
        self::assertCount(1, $this->staffMails());
        self::assertSame('Refund Ìrè Events’s card payment by hand', $this->staffMails()[0][0]);
        self::assertStringContainsString('83.00 USD of payment SOI-jan', $this->staffMails()[0][1]);
        self::assertStringContainsString(self::REFUSAL, $this->staffMails()[0][1]);
        self::assertStringContainsString('sub_1', $this->staffMails()[0][1]);
        self::assertSame(['organisation.card_cancelled'], Vec\map($this->audits(), static fn (array $one): string => $one[0]), 'no refund line in the organisation\'s log');
        self::assertSame([['Invoice', 'Ana Lima', self::REFUSAL]], $this->refusedAudits());
    }

    #[Test]
    public function aRefundPaddleRejectsByWebhookIsEmailedToStaffOnceSayingNoReasonWasGiven(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY);
        $this->saveContract('2027-01-21');
        $this->at('2027-01-21T05:00:00Z');
        self::assertSame([], $this->staffMails());

        self::mockTime(new DateTimeImmutable('2027-01-22T09:00:00Z'));
        $rejected = ['id' => 'adj_1', 'action' => 'refund', 'status' => 'rejected', 'transaction_id' => 'txn_jan', 'subscription_id' => 'sub_1'];
        $this->deliver(['event_id' => 'evt_rejected', 'event_type' => 'adjustment.updated', 'occurred_at' => '2027-01-22T09:00:00Z', 'data' => $rejected]);
        $this->deliver(['event_id' => 'evt_rejected_again', 'event_type' => 'adjustment.updated', 'occurred_at' => '2027-01-22T09:05:00Z', 'data' => $rejected]);

        self::assertSame([['txn_jan', 8300, 'rejected']], $this->refunds());
        self::assertCount(1, $this->staffMails());
        self::assertSame('Refund Ìrè Events’s card payment by hand', $this->staffMails()[0][0]);
        self::assertStringContainsString('83.00 USD of payment SOI-jan', $this->staffMails()[0][1]);
        self::assertStringContainsString(RefundSettlements::NO_REASON, $this->staffMails()[0][1]);
        $this->at('2027-01-22T10:00:00Z');
        self::assertCount(1, $this->refundsAsked(), 'not asked again');
    }

    #[Test]
    public function aRefundWhoseAnswerWasLostAndPaddleRejectedIsEmailedToStaffOnceBySettlingRun(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY);
        $this->saveContract('2027-01-21');
        $this->answers['POST /adjustments'] = [new MockResponse('', ['http_code' => 500])];
        $this->at('2027-01-21T05:00:00Z');
        self::assertSame([['txn_jan', 8300, 'requested']], $this->refunds());
        $this->held[] = ['id' => 'adj_lost', 'action' => 'refund', 'transaction_id' => 'txn_jan', 'status' => 'rejected', 'created_at' => '2027-01-21T05:00:01Z', 'totals' => ['total' => '8300']];

        $this->settleRuns('2027-01-21T05:06:00Z');
        $this->settleRuns('2027-01-21T05:11:00Z');

        self::assertSame([['txn_jan', 8300, 'rejected']], $this->refunds());
        self::assertCount(1, $this->staffMails());
        self::assertSame('Refund Ìrè Events’s card payment by hand', $this->staffMails()[0][0]);
        self::assertStringContainsString('83.00 USD of payment SOI-jan', $this->staffMails()[0][1]);
        self::assertStringContainsString(RefundSettlements::REJECTED_UNHEARD, $this->staffMails()[0][1]);
        $this->at('2027-01-21T06:00:00Z');
        self::assertCount(1, $this->refundsAsked(), 'not asked again');
    }

    #[Test]
    public function aRefundWhoseAnswerWasLostAndPaddleNeverMadeIsEmailedToStaffOnceBySettlingRun(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY);
        $this->saveContract('2027-01-21');
        $this->answers['POST /adjustments'] = [new MockResponse('', ['http_code' => 500])];
        $this->at('2027-01-21T05:00:00Z');

        $this->settleRuns('2027-01-21T05:06:00Z');
        $this->settleRuns('2027-01-21T05:11:00Z');

        self::assertSame([['txn_jan', 8300, 'unmade']], $this->refunds());
        self::assertCount(1, $this->staffMails());
        self::assertSame('Refund Ìrè Events’s card payment by hand', $this->staffMails()[0][0]);
        self::assertStringContainsString(RefundSettlements::NOT_HELD, $this->staffMails()[0][1]);
        $this->at('2027-01-21T06:00:00Z');
        self::assertCount(1, $this->refundsAsked(), 'not asked again');
    }

    #[Test]
    public function whatAnEarlierRefundLeftIsSharedAndAPaymentRefundedInFullIsNotAskedAgain(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY, adjusted: 12450);
        $this->paid('up', 5000, ['2027-01-11T05:00:00Z', '2027-01-31T05:00:00Z'], adjusted: 0);
        $this->saveContract('2027-01-21');

        $this->at('2027-01-21T05:00:00Z');

        self::assertSame([['txn_jan', 'partial', '4150']], $this->refundsAsked(), '10 of 30 days of the US$124.50 left');
    }

    #[Test]
    public function aRenewalAndAProRataUpgradeChargeAreEachRefundedTheShareOfTheirOwnDays(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY);
        $this->paid('up', 5000, ['2027-01-11T05:00:00Z', '2027-01-31T05:00:00Z'], at: '2027-01-11T05:00:00Z', onLine: true);
        $this->saveContract('2027-01-21');

        $this->at('2027-01-21T05:00:00Z');

        self::assertEqualsCanonicalizing([['txn_jan', 'partial', '8300'], ['txn_up', 'partial', '2500']], $this->refundsAsked(), '10 of 30 days, and 10 of the upgrade\'s 20, read from its line');
    }

    #[Test]
    public function anUpgradeChargeWhosePeriodPaddleStartsAtThePeriodsStartIsRefundedFromTheUpgradeDay(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY);
        $this->paid('up', 5000, self::JANUARY, at: '2027-01-11T05:00:00Z', origin: 'subscription_update');
        $this->saveContract('2027-01-21');

        $this->at('2027-01-21T05:00:00Z');

        self::assertEqualsCanonicalizing([['txn_jan', 'partial', '8300'], ['txn_up', 'partial', '2500']], $this->refundsAsked(), '10 of the upgrade\'s 20 days, not 10 of 30');
    }

    #[Test]
    public function aContractForAnOrganisationOnATrialOverACardCancelledBackToFreeCancelsNothing(): void
    {
        $subscription = $this->subscription();
        $subscription->linkToProvider(SubscriptionSource::Paddle, 'sub_1');
        self::service(SubscriptionChanger::class)->changeStatus($subscription, SubscriptionStatus::Cancelled, ChangedBy::system('paddle:canceled', 'Cancelled at Paddle.'));
        self::em()->flush();
        self::offerEnterpriseTrialsNow();
        $staff = self::em()->find(User::class, $this->staff->getId()) ?? self::fail('no staff');
        self::service(EnterpriseTrials::class)->start(self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation'), $staff, 'Evaluating before signing.');
        self::em()->clear();
        self::assertSame([SubscriptionSource::Manual, 'sub_1'], [$this->subscription()->getSource(), $this->subscription()->getExternalRef()], 'the trial keeps the old card\'s ref');
        $this->saveContract('2027-01-21');

        $this->at('2027-01-21T05:00:00Z');

        self::assertSame(1, self::em()->getConnection()->fetchOne('SELECT count(*) FROM contracts WHERE started_at IS NOT NULL'));
        self::assertSame([], $this->cancelsAsked());
        self::assertSame(0, self::em()->getConnection()->fetchOne('SELECT count(*) FROM contract_card_cancels'));
    }

    #[Test]
    public function aCancelStillUnconfirmedWhenTheOrganisationPaysByAnotherCardStopsNothing(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->saveContract('2027-01-21');
        $this->answers['POST /subscriptions/sub_1/cancel'] = [self::refused(400, ['type' => 'request_error', 'code' => 'subscription_locked_pending_changes', 'detail' => 'Subscription is locked.'])];
        $this->at('2027-01-21T05:00:00Z');
        $subscription = $this->subscription();
        $subscription->linkToProvider(SubscriptionSource::Paddle, 'sub_2');
        self::em()->flush();

        $this->at('2027-01-21T06:00:00Z');

        self::assertCount(1, $this->cancelsAsked());
        self::assertSame([], Vec\filter($this->asked, static fn (array $one): bool => Str\contains($one[0], 'sub_2')), 'the new subscription is never touched');
        self::assertStringContainsString('sub_2', Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT refusal FROM contract_card_cancels')));
    }

    #[Test]
    public function aRenewalListedSoonAfterACancelConfirmedLateIsStillRefunded(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->saveContract('2027-01-21');
        $this->answers['POST /subscriptions/sub_1/cancel'] = [self::refused(400, ['type' => 'request_error', 'code' => 'subscription_locked_pending_changes', 'detail' => 'Subscription is locked.'])];
        $this->at('2027-01-21T05:00:00Z');
        $this->at('2027-03-03T05:00:00Z');
        self::assertCount(2, $this->cancelsAsked(), 'confirmed 41 days after the term started');

        $this->paid('mar', 24900, ['2027-02-28T05:00:00Z', '2027-03-31T04:00:00Z'], at: '2027-03-03T06:00:00Z');
        $this->at('2027-03-03T07:00:00Z');

        self::assertSame([['txn_mar', 'full', null]], $this->refundsAsked());
    }

    #[Test]
    public function aContractForAnOrganisationOnFreeAndItsRenewalTermCancelNothing(): void
    {
        $this->saveContract('2027-01-21', '2027-01-30');
        $this->at('2027-01-21T05:00:00Z');
        $this->saveContract('2027-01-31', '2027-12-31', 'txn_c2');
        $this->at('2027-01-31T05:00:00Z');

        self::assertSame(2, self::em()->getConnection()->fetchOne('SELECT count(*) FROM contracts WHERE started_at IS NOT NULL'));
        self::assertSame([], $this->cancelsAsked());
        self::assertSame(0, self::em()->getConnection()->fetchOne('SELECT count(*) FROM contract_card_cancels'));
    }

    #[Test]
    public function aContractForAnOrganisationWhoseCardEndedBackToFreeCancelsNothing(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY);
        $this->deliver(['event_id' => 'evt_cancelled', 'event_type' => 'subscription.canceled', 'occurred_at' => '2027-01-10T05:00:00Z', 'data' => self::subscriptionData('canceled')]);
        self::assertSame([Plan::Free, SubscriptionSource::Paddle, 'sub_1'], [$this->subscription()->getPlan(), $this->subscription()->getSource(), $this->subscription()->getExternalRef()], 'the ended card keeps its source and ref');
        $this->saveContract('2027-01-21');

        $this->at('2027-01-21T05:00:00Z');

        self::assertSame(1, self::em()->getConnection()->fetchOne('SELECT count(*) FROM contracts WHERE started_at IS NOT NULL'));
        self::assertSame([], $this->cancelsAsked());
        self::assertSame([], $this->refundsAsked());
        self::assertSame(0, self::em()->getConnection()->fetchOne('SELECT count(*) FROM contract_card_cancels'));
        self::assertSame([], $this->audits());
    }

    #[Test]
    public function aRenewalTermAfterAContractThatTookOverACardCancelsNothing(): void
    {
        $this->onCard(BillingInterval::Month);
        $this->paid('jan', 24900, self::JANUARY);
        $this->saveContract('2027-01-21', '2027-01-30');
        $this->at('2027-01-21T05:00:00Z');
        self::assertSame([SubscriptionSource::Invoice, 'sub_1'], [$this->subscription()->getSource(), $this->subscription()->getExternalRef()], 'the term keeps the card\'s ref');
        $this->saveContract('2027-01-31', '2027-12-31', 'txn_c2');

        $this->at('2027-01-31T05:00:00Z');

        self::assertSame(2, self::em()->getConnection()->fetchOne('SELECT count(*) FROM contracts WHERE started_at IS NOT NULL'));
        self::assertCount(1, $this->cancelsAsked());
        self::assertSame(1, self::em()->getConnection()->fetchOne('SELECT count(*) FROM contract_card_cancels'));
    }

    private function onCard(BillingInterval $interval): void
    {
        $subscription = $this->subscription();
        $subscription->linkToProvider(SubscriptionSource::Paddle, 'sub_1');
        $subscription->changePlan(Plan::Enterprise, SubscriptionSource::Paddle);
        $subscription->changeBillingInterval($interval);
        self::em()->flush();
        self::em()->clear();
    }

    /** @param array{string, string} $period */
    private function paid(string $id, int $total, array $period, string $interval = 'month', string $status = 'completed', string $at = '2027-01-01T05:00:00Z', ?int $adjusted = null, bool $onLine = false, string $origin = 'subscription_recurring', ?string $event = null): void
    {
        $stretch = ['starts_at' => $period[0], 'ends_at' => $period[1]];
        $transaction = [
            'id' => 'txn_' . $id,
            'status' => $status,
            'invoice_number' => 'SOI-' . $id,
            'billed_at' => $at,
            'updated_at' => $at,
            'currency_code' => 'USD',
            'origin' => $origin,
            'subscription_id' => 'sub_1',
            'billing_period' => $onLine ? null : $stretch,
            'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => 'enterprise'],
            'items' => [['price' => ['description' => 'enterprise ' . $interval . 'ly', 'billing_cycle' => ['interval' => $interval]]]],
            'details' => [
                'totals' => ['grand_total' => (string) $total],
                'line_items' => [['id' => 'txnitm_' . $id, 'totals' => ['total' => (string) $total], 'product' => ['name' => 'Soirely Enterprise'], 'proration' => $onLine ? ['rate' => '0.66667', 'billing_period' => $stretch] : null]],
                'adjusted_totals' => null === $adjusted ? null : ['grand_total' => (string) $adjusted],
            ],
        ];
        $this->deliver(['event_id' => Uuid::v4()->toRfc4122(), 'event_type' => $event ?? 'transaction.' . $status, 'occurred_at' => $at, 'data' => $transaction]);
    }

    private function invoicePath(bool $forStaff = false): string
    {
        $id = $this->organisation->getId()->toRfc4122();

        return $forStaff ? '/api/support/organisations/' . $id . '/billing/invoices' : '/api/orgs/' . $id . '/billing/invoices';
    }

    /** @return list<array<string, mixed>> */
    private function invoiceRows(string $filter = 'all', bool $forStaff = false): array
    {
        $result = $this->requestAs(
            $forStaff ? $this->staff : $this->owner,
            'GET',
            $this->invoicePath($forStaff) . ($forStaff ? '' : '?filter=' . $filter),
            200,
        );

        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($result['invoices']);
    }

    /** @return array<string, mixed> */
    private function invoiceRow(string $id, bool $forStaff = false): array
    {
        foreach ($this->invoiceRows(forStaff: $forStaff) as $invoice) {
            if ('SOI-' . $id === $invoice['number']) {
                return $invoice;
            }
        }

        self::fail('Invoice SOI-' . $id . ' is missing.');
    }

    /** @return array<string, mixed> */
    private function requestAs(User $user, string $method, string $path, int $status): array
    {
        $held = self::em()->find(User::class, $user->getId()) ?? self::fail('User is missing.');
        $this->client->request($method, $path, server: [
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($held),
        ]);
        self::assertResponseStatusCodeSame($status);

        return Type\dict(Type\string(), Type\mixed())->coerce(Json\decode((string) $this->client->getResponse()->getContent()));
    }

    private function saveContract(string $startsOn, string $endsOn = '2027-12-31', string $invoice = 'txn_c'): void
    {
        $this->answers['POST /transactions'][] = self::answer(['id' => $invoice, 'status' => 'billed', 'invoice_number' => 'SOI-' . $invoice, 'billed_at' => '2027-01-20T12:00:00Z', 'updated_at' => '2027-01-20T12:00:00Z', 'currency_code' => 'USD', 'custom_data' => ['contract_id' => 'a contract'], 'details' => ['totals' => ['grand_total' => '249000']]]);
        $who = self::em()->find(User::class, $this->staff->getId()) ?? self::fail('no staff');
        $this->client->request('POST', '/api/support/organisations/' . $this->organisation->getId()->toRfc4122() . '/contracts', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_IDEMPOTENCY_KEY' => Uuid::v4()->toRfc4122(),
        ], content: Json\encode([
            'startsOn' => $startsOn,
            'endsOn' => $endsOn,
            'price' => '2,490',
            'discount' => null,
            'discountReason' => null,
            'paymentTerms' => 'net_30',
            'purchaseOrder' => null,
            'billingContacts' => ['finance@ire.events'],
            'reason' => 'Signed by Folake Adeyemi.',
        ]));
        self::assertSame(201, $this->client->getResponse()->getStatusCode(), (string) $this->client->getResponse()->getContent());
        self::em()->clear();
    }

    private function at(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        $command = self::service(RunContractsCommand::class);
        self::assertSame(0, $command(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())));
        self::em()->clear();
    }

    private function settleRuns(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        self::serviceById('doctrine', ManagerRegistry::class)->resetManager();
        self::assertSame(0, self::service(SettleRefundsCommand::class)(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())));
        self::em()->clear();
    }

    /** @param array<string, mixed> $event */
    private function deliver(array $event): void
    {
        $body = Json\encode($event);
        $at = Clock::get()->now()->getTimestamp();
        $this->client->request('POST', '/api/webhooks/paddle', server: ['HTTP_PADDLE_SIGNATURE' => 'ts=' . $at . ';h1=' . \hash_hmac('sha256', $at . ':' . $body, self::SECRET)], content: $body);
        self::assertResponseStatusCodeSame(200);
        self::em()->clear();
    }

    private function paddle(string $method, string $url, array $options): MockResponse
    {
        $path = Str\strip_prefix($url, 'https://paddle.test');
        $asked = $method . ' ' . $path;
        $this->asked[] = [$asked, isset($options['body']) ? Json\decode(Type\string()->coerce($options['body'])) : null];

        if ([] !== ($this->answers[$asked] ?? [])) {
            return Type\instance_of(MockResponse::class)->coerce(\array_shift($this->answers[$asked]));
        }

        return match (true) {
            Str\starts_with($asked, 'GET /customers?') => self::answer([]),
            'POST /customers' === $asked => self::answer(['id' => 'ctm_1']),
            Str\starts_with($asked, 'GET /customers/ctm_1/addresses') => self::answer([]),
            'POST /customers/ctm_1/addresses' === $asked => self::answer(['id' => 'add_1']),
            'POST /subscriptions/sub_1/cancel' === $asked => self::answer(self::subscriptionData('canceled')),
            'GET /subscriptions/sub_1' === $asked => self::answer(self::subscriptionData('active')),
            Str\starts_with($asked, 'GET /transactions/txn_') => self::answer(['details' => ['line_items' => [['id' => 'txnitm_1', 'totals' => ['total' => '1000000']]]]]),
            'POST /adjustments' === $asked => self::answer(['id' => 'adj_' . ++$this->adjustments, 'status' => 'pending_approval']),
            Str\starts_with($asked, 'GET /adjustments?') => self::answer($this->held),
            default => self::fail('Paddle was asked ' . $asked . '.'),
        };
    }

    /** @return array<string, mixed> */
    private static function subscriptionData(string $status): array
    {
        return [
            'id' => 'sub_1',
            'status' => $status,
            'custom_data' => ['plan' => 'enterprise', 'organisation_id' => self::organisationIdHeld()],
            'current_billing_period' => 'canceled' === $status ? null : ['starts_at' => '2027-01-31T05:00:00Z', 'ends_at' => '2027-02-28T05:00:00Z'],
            'scheduled_change' => null,
            'billing_cycle' => ['interval' => 'month'],
        ];
    }

    private static function organisationIdHeld(): string
    {
        return Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT id FROM organisations ORDER BY created_at LIMIT 1'));
    }

    /** @return list<array{string, mixed}> */
    private function cancelsAsked(): array
    {
        return Vec\values(Vec\filter($this->asked, static fn (array $one): bool => 'POST /subscriptions/sub_1/cancel' === $one[0]));
    }

    /** @return list<array{string, string, ?string}> each refund asked: the payment, full or partial, and a partial one's amount */
    private function refundsAsked(): array
    {
        return Vec\map(
            Vec\filter($this->asked, static fn (array $one): bool => 'POST /adjustments' === $one[0]),
            static function (array $one): array {
                $body = Type\shape(['transaction_id' => Type\string(), 'type' => Type\string(), 'items' => Type\optional(Type\vec(Type\shape(['amount' => Type\string()], true)))], true)->coerce($one[1]);

                return [$body['transaction_id'], $body['type'], $body['items'][0]['amount'] ?? null];
            },
        );
    }

    /** @return list<array{string, int, string}> */
    private function refunds(): array
    {
        return Type\vec(Type\shape([Type\string(), Type\int(), Type\string()]))->coerce(self::em()->getConnection()->fetchAllNumeric('SELECT i.provider_ref, r.amount, r.status FROM payment_refunds r JOIN invoices i ON i.id = r.invoice_id ORDER BY r.asked_at, r.id'));
    }

    /** @return list<array{string, ?string, array<string, mixed>}> */
    private function audits(): array
    {
        return Vec\map(
            self::em()->getConnection()->fetchAllAssociative("SELECT action, actor_label, changes::text AS changes FROM audit_entries WHERE action IN ('organisation.card_cancelled', 'organisation.refund_requested') ORDER BY occurred_at, id"),
            static fn (array $row): array => [Type\string()->coerce($row['action']), Type\nullable(Type\string())->coerce($row['actor_label']), Type\dict(Type\string(), Type\mixed())->coerce(Json\decode(Type\string()->coerce($row['changes'])))],
        );
    }

    /** @return list<array{string, ?string, string}> each refusal audited: its subject, who asked, and Paddle's reason */
    private function refusedAudits(): array
    {
        return Vec\map(
            self::em()->getConnection()->fetchAllAssociative("SELECT subject_type, actor_label, changes::text AS changes FROM audit_entries WHERE action = 'support.refund_refused' ORDER BY occurred_at, id"),
            static fn (array $row): array => [
                Type\string()->coerce($row['subject_type']),
                Type\nullable(Type\string())->coerce($row['actor_label']),
                Type\string()->coerce(Type\shape(['paddleReason' => Type\vec(Type\mixed())], true)->coerce(Json\decode(Type\string()->coerce($row['changes'])))['paddleReason'][1]),
            ],
        );
    }

    /**
     * @param array<string, mixed> $changes
     *
     * @return list<mixed> a refund's amount, payment, contract and subscription as audited
     */
    private static function changed(array $changes): array
    {
        return Vec\map(['refund', 'invoice', 'contract', 'subscription'], static fn (string $key): mixed => Type\vec(Type\mixed())->coerce($changes[$key] ?? [null, null])[1] ?? null);
    }

    /** @return list<array{string, string}> each staff email's subject and body */
    private function staffMails(): array
    {
        return Vec\map(
            Type\vec(Type\string())->coerce(self::em()->getConnection()->fetchFirstColumn("SELECT payload::text FROM scheduled_notifications WHERE type = 'mail.contract_card' ORDER BY created_at, id")),
            static function (string $payload): array {
                $mail = Type\shape(['subject' => Type\string(), 'body' => Type\string()], true)->coerce(Json\decode($payload));

                return [$mail['subject'], $mail['body']];
            },
        );
    }

    private function contractId(): string
    {
        return Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT id FROM contracts ORDER BY created_at LIMIT 1'));
    }

    private function subscription(): Subscription
    {
        self::em()->clear();

        return self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
    }

    private static function answer(mixed $data): MockResponse
    {
        return new MockResponse(Json\encode(['data' => $data]), ['http_code' => 200]);
    }

    /** @param array<string, mixed> $error */
    private static function refused(int $status, array $error): MockResponse
    {
        return new MockResponse(Json\encode(['error' => $error]), ['http_code' => $status]);
    }
}
