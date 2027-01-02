<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\CreditPackPurchase;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\CreditLedgerKind;
use App\Enum\UsageKind;
use App\Integrations\Paddle\PaddleApi;
use App\Integrations\Paddle\PaddleInvoices;
use App\Integrations\Paddle\PaddleSubscriptions;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Symfony\Component\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Uid\Uuid;

/** A pack's payment refunded, reversed or reinstated at Paddle, and what becomes of its credits (sc-201663). Every pack here cost 10,000, of which 2,000 is tax. */
final class PackAdjustmentsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';
    /** @mago-expect lint:no-literal-password */
    private const string SECRET = 'test-paddle-webhook-secret';

    private User $owner;
    private Organisation $organisation;
    private int $event = 0;
    /** What Paddle says every adjustment of a payment has returned, when it says. */
    private ?int $returned = null;

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2027-01-31T09:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->client->disableReboot();
        self::getContainer()->set(PaddleApi::class, $this->paddle());
    }

    #[Test]
    public function aQuarterRefundedTakesAQuarterOfThePackAndARepeatTakesNothingMore(): void
    {
        $this->bought('txn_1');

        $this->adjust('adj_1', 'refund', 2500, 'pending_approval');
        self::assertSame([1000, []], [$this->balance(), $this->adjustments()]);

        $this->adjust('adj_1', 'refund', 2500);
        $this->bought('txn_2');
        $this->adjust('adj_1', 'refund', 2500);

        self::assertSame(1750, $this->balance());
        self::assertSame([['bought', 1000], ['refunded', -250], ['bought', 1000]], $this->ledger());
        self::assertSame([['adj_1', 'deducted', -250, 0]], $this->adjustments());
    }

    #[Test]
    public function onlyWhatIsUnspentOfThePackIsTakenAndNeverFromAnother(): void
    {
        $this->bought('txn_1');
        $this->use(900);
        $this->later();
        $this->bought('txn_2');

        $this->adjust('adj_1', 'refund', 2500);
        self::assertSame(1000, $this->balance());

        $this->adjust('adj_2', 'refund', 7500);
        self::assertSame(1000, $this->balance());
        self::assertSame([['bought', 1000], ['used', -900], ['bought', 1000], ['refunded', -100]], $this->ledger(), 'nothing left to take makes no line');
        self::assertSame([['adj_1', 'deducted', -100, 0], ['adj_2', 'unchanged', 0, 0]], $this->adjustments());
    }

    #[Test]
    public function twoRefundsRoundDownOnceOverBoth(): void
    {
        $this->bought('txn_1');
        $this->adjust('adj_1', 'refund', 1255);
        $this->adjust('adj_2', 'refund', 1255);

        self::assertSame([['bought', 1000], ['refunded', -125], ['refunded', -126]], $this->ledger());
    }

    #[Test]
    #[TestWith(['chargeback'])]
    #[TestWith(['chargeback_warning'])]
    public function aReversalTakesThePackBackAsItsOwnKindOfLineAndCountsARefundOnce(string $action): void
    {
        $this->bought('txn_1');
        $this->adjust('adj_1', 'refund', 2500);
        $this->adjust('adj_2', $action, 10000);

        self::assertSame([['bought', 1000], ['refunded', -250], ['reversed', -750]], $this->ledger());
        self::assertSame(['reversed', 'refunded', 'bought'], $this->shown());
    }

    #[Test]
    #[TestWith(['refund', 'chargeback', [['refunded', -250]]])]
    #[TestWith(['refund', 'chargeback_warning', [['refunded', -250]]])]
    #[TestWith(['chargeback', 'refund', [['reversed', -250]]])]
    #[TestWith(['chargeback_warning', 'chargeback', [['reversed', -250]]])]
    public function twoAdjustmentsOfTheSameQuarterTakeItOnce(string $first, string $second, array $lines): void
    {
        $this->bought('txn_1');
        $this->adjust('adj_1', $first, 2500);
        $this->adjust('adj_2', $second, 2500);

        self::assertSame([['bought', 1000], ...$lines], $this->ledger());
        self::assertSame(['adj_2', 'unchanged', 0, 0], $this->adjustments()[1]);
    }

    #[Test]
    public function aWarningUndoneWhileItsChargebackOrARefundStandsReturnsOnlyWhatNeitherCovers(): void
    {
        $this->bought('txn_1');
        $this->adjust('adj_1', 'refund', 2500);
        $this->adjust('adj_2', 'chargeback_warning', 10000);
        $this->adjust('adj_3', 'chargeback', 5000);
        $this->adjust('adj_4', 'chargeback_warning_reverse', -10000);

        self::assertSame([['bought', 1000], ['refunded', -250], ['reversed', -750], ['restored', 500]], $this->ledger());
    }

    #[Test]
    #[TestWith([5000, 'partial', null, 500])]
    #[TestWith([5000, 'full', null, 500])]
    #[TestWith([5000, 'partial', 7500, 500])]
    #[TestWith([5000, 'full', 7500, 500])]
    #[TestWith([7500, 'partial', 10000, 750])]
    #[TestWith([7500, 'full', 10000, 750])]
    public function aRefundAndAReversalThatMayOverlapCountTheLargerWhateverPaddlesTotalForThePaymentImplies(int $reversed, string $type, ?int $returned, int $taken): void
    {
        $this->bought('txn_1');
        $this->adjust('adj_1', 'refund', 2500, lines: ['txnitm_1']);
        $this->returned = $returned;
        $this->adjust('adj_2', 'chargeback', $reversed, type: $type, lines: ['txnitm_1']);
        $this->adjust('adj_2', 'chargeback', $reversed, type: $type, lines: ['txnitm_1']);
        $this->adjust('adj_1', 'refund', 2500, lines: ['txnitm_1']);

        self::assertSame([['bought', 1000], ['refunded', -250], ['reversed', 250 - $taken]], $this->ledger());
        self::assertTrue($this->overlapUnclear());

        $this->adjust('adj_3', 'chargeback_reverse', -$reversed, type: $type, lines: ['txnitm_1']);

        self::assertSame(750, $this->balance(), 'the refund still stands');
        self::assertFalse($this->overlapUnclear());
    }

    #[Test]
    public function aWarningUndoneBesideAChargebackOfAnotherLineThanTheRefundReturnsOnlyTheRest(): void
    {
        $this->bought('txn_1');
        $this->adjust('adj_1', 'refund', 2500, lines: ['txnitm_1']);
        $this->adjust('adj_2', 'chargeback_warning', 10000, lines: ['txnitm_1', 'txnitm_2']);
        $this->adjust('adj_3', 'chargeback', 5000, lines: ['txnitm_2']);
        $this->adjust('adj_2', 'chargeback_warning', 10000, 'reversed', lines: ['txnitm_1', 'txnitm_2']);

        self::assertSame([['bought', 1000], ['refunded', -250], ['reversed', -750], ['restored', 250]], $this->ledger());
    }

    #[Test]
    #[TestWith(['refund', 2500, 'chargeback', 5000, 'adj_1'])]
    #[TestWith(['refund', 2500, 'chargeback', 5000, 'adj_2'])]
    #[TestWith(['chargeback', 5000, 'refund', 2500, 'adj_1'])]
    #[TestWith(['chargeback', 5000, 'refund', 2500, 'adj_2'])]
    public function aLaterDeliveryThatNamesSeparateLinesTakesTheRestOnceAndItsReinstatementReturnsIt(string $first, int $one, string $second, int $two, string $late): void
    {
        $this->bought('txn_1');
        $this->adjust('adj_1', $first, $one, lines: 'adj_1' === $late ? [] : ['txnitm_1']);
        $this->adjust('adj_2', $second, $two, lines: 'adj_2' === $late ? [] : ['txnitm_2']);
        self::assertSame([500, true], [$this->balance(), $this->overlapUnclear()]);

        [$action, $total, $line] = 'adj_1' === $late ? [$first, $one, 'txnitm_1'] : [$second, $two, 'txnitm_2'];
        $this->adjust($late, $action, $total, lines: [$line]);
        $this->adjust($late, $action, $total, lines: [$line]);
        $this->adjust($late, $action, $total);
        self::assertSame([250, false], [$this->balance(), $this->overlapUnclear()]);
        self::assertSame(['reversed', -250], Iter\last($this->ledger()));

        $this->adjust('adj_3', 'chargeback_reverse', -5000);
        self::assertSame(750, $this->balance());
    }

    #[Test]
    #[TestWith([5000, 750])]
    #[TestWith([7500, 1000])]
    public function aRefundThenAReversalOfThePacksOtherLineTakeBothOnceAndTheReinstatementLeavesTheRefund(int $reversed, int $taken): void
    {
        $this->bought('txn_1');
        $this->adjust('adj_1', 'refund', 2500, lines: ['txnitm_1']);
        self::assertSame([750, false], [$this->balance(), $this->overlapUnclear()]);

        $this->adjust('adj_2', 'chargeback', $reversed, lines: ['txnitm_2']);
        $this->adjust('adj_2', 'chargeback', $reversed, lines: ['txnitm_2']);
        $this->adjust('adj_1', 'refund', 2500, lines: ['txnitm_1']);

        self::assertSame([['bought', 1000], ['refunded', -250], ['reversed', 250 - $taken]], $this->ledger());
        self::assertSame([1000 - $taken, false], [$this->balance(), $this->overlapUnclear()]);

        $this->adjust('adj_3', 'chargeback_reverse', -$reversed, lines: ['txnitm_2']);

        self::assertSame([750, false], [$this->balance(), $this->overlapUnclear()]);
    }

    #[Test]
    public function aDeclinedRefundAndAPlansRefundOrReversalLeavePacksAlone(): void
    {
        $this->bought('txn_1');
        $this->adjust('adj_1', 'refund', 10000, 'rejected');
        $this->adjust('adj_2', 'chargeback', 10000, 'pending_approval');
        $this->adjust('adj_3', 'refund', 10000, transaction: 'txn_plan');
        $this->adjust('adj_4', 'chargeback', 10000, transaction: 'txn_plan');

        self::assertSame([[['bought', 1000]], []], [$this->ledger(), $this->adjustments()]);
    }

    #[Test]
    public function aPooledAccountsUseTakesIncludedCreditsFirstThenTheOldestPackWhicheverOrganisationSent(): void
    {
        $second = $this->pooled();
        self::service(IncludedCredits::class)->bringUpToDate();
        $this->bought('txn_1');
        $this->later();
        $this->bought('txn_2');
        $this->use(300);
        $this->use(400, $second);

        $this->adjust('adj_1', 'refund', 10000);
        $this->adjust('adj_2', 'chargeback', 10000, transaction: 'txn_2');

        self::assertSame([['refunded', -400], ['reversed', -1000]], Vec\slice($this->ledger(), 6));
        self::assertSame(0, $this->balance());
    }

    /**
     * @param int                            $used     of the pack's 1,000 before it is reversed
     * @param int                            $refunded what a refund still standing returned, in minor units
     * @param list<array{0: string, 1: int}> $lines
     */
    #[Test]
    #[TestWith([900, 0, [['reversed', -100], ['restored', 100]]])]
    #[TestWith([0, 2500, [['reversed', -1000], ['restored', 750]]])]
    #[TestWith([1000, 0, []])]
    public function aReinstatedPaymentReturnsWhatItsReversalTookLessWhatARefundStillCovers(int $used, int $refunded, array $lines): void
    {
        $this->bought('txn_1');
        $this->use($used);
        $this->adjust('adj_1', 'chargeback', 10000);

        if ($refunded > 0) {
            $this->adjust('adj_2', 'refund', $refunded);
        }

        $this->adjust('adj_3', 'chargeback_reverse', -10000);
        $this->adjust('adj_1', 'chargeback', 10000, 'reversed');
        $this->adjust('adj_3', 'chargeback_reverse', -10000);

        self::assertSame($lines, Vec\filter($this->ledger(), static fn (array $line): bool => 'bought' !== $line[0] && 'used' !== $line[0]));
    }

    #[Test]
    public function aReversalHeardAfterItsReinstatementTakesNothing(): void
    {
        $this->bought('txn_1');
        $this->adjust('adj_2', 'chargeback_reverse', -10000);
        $this->adjust('adj_1', 'chargeback', 10000);

        self::assertSame([['bought', 1000]], $this->ledger());
    }

    #[Test]
    public function anAdjustmentAheadOfItsPaymentAppliesOnceThePackIsPaid(): void
    {
        $this->opened('txn_1');
        $this->adjust('adj_1', 'refund', 2500);
        self::assertSame([], $this->ledger());

        $this->paid('txn_1');
        $this->paid('txn_1');

        self::assertSame([['bought', 1000], ['refunded', -250]], $this->ledger());
    }

    #[Test]
    public function aPackWithNoPurchaseAndOneInAnotherCurrencyAreRecordedAndChangeNothing(): void
    {
        $this->bought('txn_1');
        $this->adjust('adj_1', 'refund', 10000, transaction: 'txn_stranger');
        $this->adjust('adj_2', 'chargeback_reverse', -10000, transaction: 'txn_stranger');
        $this->adjust('adj_3', 'refund', 10000, currency: 'USD');

        self::assertSame([['bought', 1000]], $this->ledger());
        self::assertSame([['adj_1', 'unmatched', 0, 0], ['adj_2', 'unmatched', 0, 0], ['adj_3', 'incomparable', 0, 0]], $this->adjustments());
    }

    #[Test]
    public function aClosedAccountsPackIsLeftForReconciliationAndTheAccountItMovedToIsNotTouched(): void
    {
        $second = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Weddings', 'GB', 'Europe/London');
        self::em()->flush();
        $this->bought('txn_1');
        $this->use(300);
        $from = $this->subscription($this->organisation)->getBillingAccount()->getId();
        $to = $this->subscription($second)->getBillingAccount()->getId();
        $ledger = self::service(CreditLedger::class);
        $ledger->write($from, null, CreditLedgerKind::Moved, -700, 'closed/' . $from->toRfc4122() . '/out');
        $ledger->write($to, null, CreditLedgerKind::Moved, 700, 'closed/' . $from->toRfc4122() . '/in');
        self::connection()->executeStatement('UPDATE subscriptions SET billing_account_id = ? WHERE organisation_id = ?', [$to->toRfc4122(), $this->organisation->getId()->toRfc4122()]);
        self::connection()->executeStatement("UPDATE billing_accounts SET closed_at = '2027-01-31 09:00:00' WHERE id = ?", [$from->toRfc4122()]);
        self::em()->clear();

        $this->adjust('adj_1', 'refund', 2500);
        $this->adjust('adj_2', 'chargeback', 10000);
        $this->adjust('adj_3', 'chargeback_reverse', -10000);

        self::assertSame(700, $this->balance());
        self::assertSame([['adj_1', 'account_closed', 0, 250], ['adj_2', 'account_closed', 0, 450], ['adj_3', 'account_closed', 0, 0]], $this->adjustments());
    }

    #[Test]
    public function aMessageNotYetHandedOverLosesItsCreditsAndOneHandedOverKeepsThem(): void
    {
        $this->bought('txn_1');
        $meter = self::service(UsageMeter::class);
        $sms = new MeteredUse(UsageKind::Sms, 1, 'NG');
        $gone = $meter->reserve($this->organisation->getId(), $sms);
        $meter->handOff($gone->reservationId);
        $queued = $meter->reserve($this->organisation->getId(), $sms);
        $price = $gone->creditsPerUnit;

        $this->adjust('adj_1', 'refund', 10000);

        self::assertSame([$price, $price], [$this->balance(), $this->held()], 'only what the message on its way needs is left');
        self::assertSame([true, false, false], [$meter->isUnfunded($queued->reservationId), $meter->handOff($queued->reservationId), $meter->isUnfunded($gone->reservationId)]);

        $meter->settle($gone->reservationId, 'delivery', $sms);
        self::assertSame([0, 0], [$this->balance(), $this->held()]);
    }

    #[Test]
    public function aPartialRefundTakesTheCreditsOfTheMessageSetAsideLast(): void
    {
        $this->bought('txn_1');
        $meter = self::service(UsageMeter::class);
        $sms = new MeteredUse(UsageKind::Sms, 1, 'NG');
        $first = $meter->reserve($this->organisation->getId(), $sms);
        $last = $meter->reserve($this->organisation->getId(), $sms);
        $this->use(1000 - 2 * $first->creditsPerUnit);

        $this->adjust('adj_1', 'refund', $first->creditsPerUnit * 10);

        self::assertSame([$first->creditsPerUnit, $first->creditsPerUnit], [$this->balance(), $this->held()]);
        self::assertSame([false, true], [$meter->isUnfunded($first->reservationId), $meter->isUnfunded($last->reservationId)]);
    }

    private function bought(string $transactionId): void
    {
        $this->opened($transactionId);
        $this->paid($transactionId);
    }

    private function opened(string $transactionId): void
    {
        $subscription = $this->subscription($this->organisation);
        self::em()->persist(new CreditPackPurchase($transactionId, $subscription->getBillingAccount(), $subscription->getOrganisation(), null, 1000, Clock\now()));
        self::em()->flush();
    }

    private function paid(string $transactionId): void
    {
        $this->deliver('transaction.paid', self::transaction($transactionId));
    }

    /** @param list<string> $lines the transaction lines it adjusts */
    private function adjust(string $id, string $action, int $total, string $status = 'approved', string $transaction = 'txn_1', string $currency = 'GBP', string $type = 'partial', array $lines = []): void
    {
        $this->deliver('adjustment.updated', [
            'id' => $id,
            'action' => $action,
            'status' => $status,
            'type' => $type,
            'transaction_id' => $transaction,
            'currency_code' => $currency,
            'items' => Vec\map($lines, static fn (string $line): array => ['id' => 'adjitm_1', 'item_id' => $line, 'type' => 'partial']),
            'totals' => ['subtotal' => (string) ($total - Math\div($total, 5)), 'tax' => (string) Math\div($total, 5), 'total' => (string) $total, 'currency_code' => $currency],
        ]);
    }

    /** @param array<string, mixed> $data */
    private function deliver(string $type, array $data): void
    {
        $body = Json\encode(['event_id' => 'evt_' . ++$this->event, 'event_type' => $type, 'occurred_at' => Clock\now()->format(\DATE_ATOM), 'data' => $data]);
        $at = Clock\now()->getTimestamp();
        $this->client->request('POST', '/api/webhooks/paddle', server: ['HTTP_PADDLE_SIGNATURE' => 'ts=' . $at . ';h1=' . \hash_hmac('sha256', $at . ':' . $body, self::SECRET)], content: $body);

        self::assertResponseStatusCodeSame(200);
        self::em()->clear();
    }

    /** @return array<string, mixed> */
    private static function transaction(string $id): array
    {
        return [
            'id' => $id,
            'status' => 'completed',
            'subscription_id' => null,
            'currency_code' => 'GBP',
            'custom_data' => 'txn_plan' === $id ? ['plan' => 'solo'] : ['credits' => 1000],
            'details' => [
                'totals' => ['subtotal' => '8000', 'tax' => '2000', 'total' => '10000', 'grand_total' => '10000'],
                'line_items' => [
                    ['id' => 'txnitm_1', 'totals' => ['subtotal' => '2000', 'tax' => '500', 'total' => '2500']],
                    ['id' => 'txnitm_2', 'totals' => ['subtotal' => '6000', 'tax' => '1500', 'total' => '7500']],
                ],
            ],
        ];
    }

    /**
     * @param array<string, mixed> $transaction
     *
     * @return array<string, mixed>
     */
    private function adjusted(array $transaction): array
    {
        if (null === $this->returned) {
            return $transaction;
        }

        $left = 10000 - $this->returned;

        $details = Type\dict(Type\string(), Type\mixed())->coerce($transaction['details'] ?? []);

        return [...$transaction, 'details' => [...$details, 'adjusted_totals' => ['total' => (string) $left, 'tax' => (string) Math\div($left, 5), 'grand_total' => (string) $left]]];
    }

    private function overlapUnclear(): bool
    {
        return Type\bool()->coerce(self::connection()->fetchOne("SELECT overlap_unclear FROM credit_pack_purchases WHERE transaction_ref = 'txn_1'"));
    }

    private function paddle(): PaddleApi
    {
        return new PaddleApi(
            new MockHttpClient(fn (string $method, string $url): MockResponse => new MockResponse(Json\encode(['data' => $this->adjusted(self::transaction(Str\strip_prefix($url, 'https://paddle.test/transactions/')))]))),
            self::em(),
            self::service(PaddleSubscriptions::class),
            self::service(PaddleInvoices::class),
            self::service(ClockInterface::class),
            'https://paddle.test',
            'test-key',
        );
    }

    private function later(): void
    {
        self::mockTime(Clock\now()->modify('+1 minute'));
    }

    private function use(int $credits, ?Organisation $by = null): void
    {
        $by ??= $this->organisation;
        $account = $this->subscription($by)->getBillingAccount()->getId();
        self::connection()->transactional(static fn () => self::service(CreditLedger::class)->used($account, $by->getId(), $credits, 'usage/' . Uuid::v7()->toRfc4122()));
    }

    private function pooled(): Organisation
    {
        $second = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Weddings', 'GB', 'Europe/London');
        self::em()->flush();
        self::connection()->executeStatement(
            'UPDATE subscriptions SET billing_account_id = ? WHERE organisation_id = ?',
            [$this->subscription($this->organisation)->getBillingAccount()->getId()->toRfc4122(), $second->getId()->toRfc4122()],
        );
        self::em()->clear();

        return $second;
    }

    private function balance(): int
    {
        return Type\int()->coerce(self::connection()->fetchOne('SELECT credit_balance FROM billing_accounts WHERE id = ?', [$this->accountId()]));
    }

    private function held(): int
    {
        return Type\int()->coerce(self::connection()->fetchOne('SELECT credits_held FROM billing_accounts WHERE id = ?', [$this->accountId()]));
    }

    private function accountId(): string
    {
        return Type\string()->coerce(self::connection()->fetchOne('SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?', [$this->organisation->getId()->toRfc4122()]));
    }

    /** @return list<array{0: string, 1: int}> */
    private function ledger(): array
    {
        return Type\vec(Type\shape([0 => Type\string(), 1 => Type\int()]))->coerce(self::connection()->fetchAllNumeric("SELECT kind, credits FROM credit_ledger_entries WHERE kind <> 'moved' ORDER BY occurred_at, id"));
    }

    /** @return list<array{0: string, 1: ?string, 2: int, 3: int}> */
    private function adjustments(): array
    {
        return Type\vec(Type\shape([0 => Type\string(), 1 => Type\nullable(Type\string()), 2 => Type\int(), 3 => Type\int()]))->coerce(self::connection()->fetchAllNumeric('SELECT adjustment_ref, outcome, credits, unrecovered FROM credit_pack_adjustments ORDER BY adjustment_ref'));
    }

    /** @return list<string> the kinds All credit entries lists, newest first */
    private function shown(): array
    {
        $this->client->setServerParameter('HTTP_AUTHORIZATION', 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($this->owner));
        $this->client->request('GET', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/billing/credits/entries');
        self::assertResponseIsSuccessful();

        return Vec\map(
            Json\typed((string) $this->client->getResponse()->getContent(), Type\shape(['lines' => Type\vec(Type\shape(['kind' => Type\string()], true))], true))['lines'],
            static fn (array $line): string => $line['kind'],
        );
    }

    private function subscription(Organisation $of): Subscription
    {
        return self::service(SubscriptionRepository::class)->findCurrentOf($of->getId());
    }

    private static function connection(): Connection
    {
        return self::em()->getConnection();
    }
}
