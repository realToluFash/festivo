<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\CreditLedgerKind;
use App\Enum\Plan;
use App\Enum\SubscriptionStatus;
use App\Enum\UsageKind;
use App\Repository\SubscriptionRepository;
use App\Repository\UserRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** The month of included credits a paid plan bought from Free starts (sc-220349). Free includes 50 a month, Solo 500 and Agency 1,500. */
final class OpeningCreditsTest extends ApiTestCase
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

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2027-01-31T09:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ire Events', 'GB', 'Europe/London');
        self::em()->flush();
        self::service(IncludedCredits::class)->bringUpToDate();
    }

    #[Test]
    #[TestWith([Plan::Solo, 'month', 500])]
    #[TestWith([Plan::Solo, 'year', 500])]
    #[TestWith([Plan::Agency, 'month', 1500])]
    #[TestWith([Plan::Agency, 'year', 1500])]
    public function aPlanBoughtMidMonthLapsesWhatFreeHadLeftAndGivesItsWholeMonthFromThen(Plan $plan, string $interval, int $included): void
    {
        $this->use(20);
        self::mockTime(new DateTimeImmutable('2027-02-10T10:00:00Z'));
        $this->starts($plan, $interval);
        self::assertSame([['included', 50], ['used', -20], ['lapsed', -30], ['included', $included]], $this->ledger());

        $this->bringUpToDateAt('2027-02-28T09:00:30Z');
        self::assertSame($included, $this->balance(), 'the month Free had begun ends with nothing to give');

        $this->bringUpToDateAt('2027-03-10T09:59:59Z');
        self::assertCount(4, $this->ledger());
        $this->bringUpToDateAt('2027-03-10T10:00:00Z');
        self::assertSame([['lapsed', -$included], ['included', $included]], Vec\slice($this->ledger(), 4));
    }

    #[Test]
    public function agencyBoughtAgainAfterItEndedStartsWithAllItsCreditsAndNoZeroLapse(): void
    {
        self::mockTime(new DateTimeImmutable('2027-01-31T10:00:00Z'));
        $this->starts(Plan::Agency);
        $this->use(100);
        self::mockTime(new DateTimeImmutable('2027-02-05T10:00:00Z'));
        $this->deliver('subscription.canceled', 'canceled', Plan::Agency);
        self::assertSame(0, $this->balance());
        $before = $this->ledger();

        self::mockTime(new DateTimeImmutable('2027-02-10T10:00:00Z'));
        $this->starts(Plan::Agency, ref: 'sub_2');

        self::assertSame(1500, $this->balance());
        self::assertSame([...$before, ['included', 1500]], $this->ledger());
        $this->bringUpToDateAt('2027-02-28T10:00:30Z');
        self::assertSame([...$before, ['included', 1500]], $this->ledger());
        $this->bringUpToDateAt('2027-03-10T10:00:30Z');
        self::assertSame([...$before, ['included', 1500], ['lapsed', -1500], ['included', 1500]], $this->ledger());
    }

    #[Test]
    #[TestWith([['subscription.created', 'subscription.activated', 'subscription.updated']])]
    #[TestWith([['subscription.activated', 'subscription.created', 'subscription.updated']])]
    /** @param list<string> $types */
    public function everyEventOfOneActivationInAnyOrderGivesOneMonthAndKeepsWhatWasSpent(array $types): void
    {
        self::mockTime(new DateTimeImmutable('2027-02-10T10:00:00Z'));

        foreach ($types as $type) {
            $this->starts(Plan::Agency, type: $type);
            self::service(IncludedCredits::class)->bringUpToDate();
        }

        $this->use(200);
        $this->event = 0;

        foreach ($types as $type) {
            $this->starts(Plan::Agency, type: $type);
            self::service(IncludedCredits::class)->bringUpToDate();
        }

        self::assertSame([['included', 50], ['lapsed', -50], ['included', 1500], ['used', -200]], $this->ledger());
        $this->bringUpToDateAt('2027-03-10T10:00:00Z');
        self::assertSame(1500, $this->balance(), 'the month is counted from the activation');
    }

    /** An Enterprise contract that ended with an invoice long overdue leaves Free read-only. */
    #[Test]
    public function aPlanBoughtFromFreeWhileReadOnlyOpensItsMonthOnceItIsPaid(): void
    {
        self::service(SubscriptionChanger::class)->changeStatus(
            self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId()),
            SubscriptionStatus::ReadOnly,
            ChangedBy::system('test', 'An invoice on the contract is more than 30 days overdue.'),
        );
        self::mockTime(new DateTimeImmutable('2027-02-10T10:00:00Z'));
        $this->starts(Plan::Solo);
        self::assertSame([Plan::Free, SubscriptionStatus::ReadOnly], $this->planAndStatus());
        self::assertSame([['included', 50]], $this->ledger());

        $this->post(['event_id' => 'evt_paid', 'event_type' => 'transaction.completed', 'occurred_at' => Clock\now()->format(\DATE_ATOM), 'data' => [
            'id' => 'txn_1',
            'status' => 'completed',
            'origin' => 'web',
            'subscription_id' => 'sub_1',
            'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => Plan::Solo->value],
            'payments' => [],
        ]]);
        $this->starts(Plan::Solo, type: 'subscription.updated');
        self::assertSame([Plan::Solo, SubscriptionStatus::Active], $this->planAndStatus());
        self::assertSame([['included', 50], ['lapsed', -50], ['included', 500]], $this->ledger());
    }

    #[Test]
    public function aPaymentThatFailedAtCheckoutLeavesFreesMonth(): void
    {
        self::mockTime(new DateTimeImmutable('2027-02-10T10:00:00Z'));
        $this->post(['event_id' => 'evt_failed', 'event_type' => 'transaction.payment_failed', 'occurred_at' => Clock\now()->format(\DATE_ATOM), 'data' => [
            'id' => 'txn_1',
            'status' => 'ready',
            'customer_id' => 'ctm_1',
            'subscription_id' => null,
            'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => Plan::Agency->value],
        ]]);

        self::assertSame([['included', 50]], $this->ledger());
        $this->bringUpToDateAt('2027-02-28T09:00:00Z');
        self::assertSame([['included', 50], ['lapsed', -50], ['included', 50]], $this->ledger());
    }

    #[Test]
    public function onAPooledAccountOnlyTheBuyersMonthLapses(): void
    {
        $this->pooled();
        $ledger = self::service(CreditLedger::class);
        $ledger->write($this->account(), $this->organisation->getId(), CreditLedgerKind::Bought, 1000, 'bought/txn_1');
        $ledger->write($this->account(), $this->organisation->getId(), CreditLedgerKind::Granted, 200, 'support/1');
        self::assertSame(1300, $this->balance());

        self::mockTime(new DateTimeImmutable('2027-02-10T10:00:00Z'));
        $this->starts(Plan::Solo);

        self::assertSame(1000 + 200 + 50 + 500, $this->balance());
        self::assertSame([['lapsed', -50], ['included', 500]], Vec\slice($this->ledger(), 4));
    }

    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function whatAPendingTextHoldsStaysInTheOldMonthAndPaysForItLeavingTheNewOneWhole(bool $handedOff): void
    {
        $meter = self::service(UsageMeter::class);
        $sms = new MeteredUse(UsageKind::Sms, 1, 'GB');
        $hold = $meter->reserve($this->organisation->getId(), $sms);
        self::assertGreaterThan(0, $hold->creditsPerUnit);

        if ($handedOff) {
            $meter->handOff($hold->reservationId);
        }

        self::mockTime(new DateTimeImmutable('2027-02-10T10:00:00Z'));
        $this->starts(Plan::Solo);

        self::assertSame([['included', 50], ['lapsed', $hold->creditsPerUnit - 50], ['included', 500]], $this->ledger());
        self::assertFalse($meter->isUnfunded($hold->reservationId));

        $meter->settle($hold->reservationId, 'delivery', $sms);
        self::assertSame(500, $this->balance());
        $this->bringUpToDateAt('2027-03-10T10:00:00Z');
        self::assertSame(500, $this->balance(), 'nothing of either month is carried over');
    }

    #[Test]
    public function whatAPendingTextGivesBackLapsesWithTheOldMonth(): void
    {
        $meter = self::service(UsageMeter::class);
        $hold = $meter->reserve($this->organisation->getId(), new MeteredUse(UsageKind::Sms, 1, 'GB'));
        self::mockTime(new DateTimeImmutable('2027-02-10T10:00:00Z'));
        $this->starts(Plan::Solo);

        $meter->release($hold->reservationId);

        self::assertSame([['included', 50], ['lapsed', $hold->creditsPerUnit - 50], ['included', 500], ['lapsed', -$hold->creditsPerUnit]], $this->ledger());
        self::assertSame(500, $this->balance());
    }

    private function starts(Plan $plan, string $interval = 'month', string $ref = 'sub_1', string $type = 'subscription.created'): void
    {
        $this->deliver($type, 'active', $plan, $interval, $ref, ['starts_at' => '2027-02-10T10:00:00Z', 'ends_at' => 'month' === $interval ? '2027-03-10T10:00:00Z' : '2028-02-10T10:00:00Z']);
    }

    /** @param ?array{starts_at: string, ends_at: string} $period */
    private function deliver(string $type, string $status, Plan $plan, string $interval = 'month', string $ref = 'sub_1', ?array $period = null): void
    {
        $at = Clock\now();

        if (null !== $period && $at < new DateTimeImmutable($period['starts_at'])) {
            $period = ['starts_at' => $at->format(\DATE_ATOM), 'ends_at' => $at->modify('+1 month')->format(\DATE_ATOM)];
        }

        $this->post(['event_id' => 'evt_' . $ref . ++$this->event, 'event_type' => $type, 'occurred_at' => $at->format(\DATE_ATOM), 'data' => [
            'id' => $ref,
            'status' => $status,
            'customer_id' => 'ctm_1',
            'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => $plan->value],
            'billing_cycle' => ['interval' => $interval, 'frequency' => 1],
            'current_billing_period' => $period,
        ]]);
    }

    /** @param array<string, mixed> $event */
    private function post(array $event): void
    {
        $body = Json\encode($event);
        $at = Clock\now()->getTimestamp();
        $this->client->request('POST', '/api/webhooks/paddle', server: ['HTTP_PADDLE_SIGNATURE' => 'ts=' . $at . ';h1=' . \hash_hmac('sha256', $at . ':' . $body, self::SECRET)], content: $body);

        self::assertResponseStatusCodeSame(200);
        self::em()->clear();
    }

    private function bringUpToDateAt(string $at): void
    {
        self::mockTime(new DateTimeImmutable($at));
        self::service(IncludedCredits::class)->bringUpToDate();
    }

    /** A second organisation on Free that the same account pays for, its month begun on 5 February. */
    private function pooled(): void
    {
        self::mockTime(new DateTimeImmutable('2027-02-05T09:00:00Z'));
        $owner = self::service(UserRepository::class)->find($this->owner->getId());
        self::assertNotNull($owner);
        $second = self::service(OrganisationFounder::class)->found($owner, 'Ire Weddings', 'GB', 'Europe/London');
        self::em()->flush();
        self::em()->getConnection()->executeStatement(
            'UPDATE subscriptions SET billing_account_id = ? WHERE organisation_id = ?',
            [$this->account()->toRfc4122(), $second->getId()->toRfc4122()],
        );
        self::em()->clear();
        self::service(IncludedCredits::class)->bringUpToDate();
    }

    private function use(int $credits): void
    {
        $account = $this->account();
        self::em()->getConnection()->transactional(fn () => self::service(CreditLedger::class)->used($account, $this->organisation->getId(), $credits, 'usage/' . Uuid::v7()->toRfc4122()));
    }

    private function account(): Uuid
    {
        return self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId())->getBillingAccount()->getId();
    }

    /** @return array{0: Plan, 1: SubscriptionStatus} */
    private function planAndStatus(): array
    {
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());

        return [$subscription->getPlan(), $subscription->getStatus()];
    }

    private function balance(): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT credit_balance FROM billing_accounts WHERE id = ?', [$this->account()->toRfc4122()]));
    }

    /** @return list<array{0: string, 1: int}> */
    private function ledger(): array
    {
        return Type\vec(Type\shape([0 => Type\string(), 1 => Type\int()]))->coerce(self::em()->getConnection()->fetchAllNumeric('SELECT kind, credits FROM credit_ledger_entries ORDER BY id'));
    }
}
