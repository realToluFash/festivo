<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Billing\Entitlements;
use App\Domain\Billing\Meter\Exception\ReservationRefused;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\CreditLedgerKind;
use App\Enum\Plan;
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
use Symfony\Component\Clock;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** What becomes of a month's included credits when its plan ends before the month does (sc-201663). Agency includes 1,500 a month and Free 50. */
final class EndedPlanCreditsTest extends ApiTestCase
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
        $this->subscription('subscription.created', 'active', '2027-01-31T09:00:00Z', '2027-02-28T09:00:00Z');
        self::service(IncludedCredits::class)->bringUpToDate();
    }

    #[Test]
    public function aPlanCancelledAtOnceTakesItsUnusedIncludedCreditsSoTheNextTextWaits(): void
    {
        $this->use(100);
        self::assertSame(1400, $this->balance());

        self::mockTime(new DateTimeImmutable('2027-02-05T10:00:00Z'));
        $this->subscription('subscription.canceled', 'canceled');

        self::assertSame([['included', 1500], ['used', -100], ['lapsed', -1400]], $this->ledger());
        $this->expectException(ReservationRefused::class);
        self::service(UsageMeter::class)->reserve($this->organisation->getId(), new MeteredUse(UsageKind::Sms, 1, 'NG'));
    }

    #[Test]
    public function theMonthKeepsWhatFreeIncludesLessWhatItAlreadyUsedAndRenewsOnFree(): void
    {
        $this->use(30);

        self::mockTime(new DateTimeImmutable('2027-02-05T10:00:00Z'));
        $this->subscription('subscription.updated', 'canceled');
        $this->subscription('subscription.canceled', 'canceled');
        self::service(IncludedCredits::class)->bringUpToDate();
        self::assertSame([['included', 1500], ['used', -30], ['lapsed', -1450]], $this->ledger(), 'Paddle tells one end twice, and it takes the credits once');

        self::mockTime(new DateTimeImmutable('2027-02-28T09:00:01Z'));
        self::service(IncludedCredits::class)->bringUpToDate();
        self::assertSame([['included', 1500], ['used', -30], ['lapsed', -1450], ['lapsed', -20], ['included', 50]], $this->ledger());
    }

    #[Test]
    public function boughtCreditsStayAndPayForTheNextText(): void
    {
        $this->use(100);
        $this->bought(1000);

        self::mockTime(new DateTimeImmutable('2027-02-05T10:00:00Z'));
        $this->subscription('subscription.canceled', 'canceled');

        self::assertSame(1000, $this->balance());
        self::service(UsageMeter::class)->reserve($this->organisation->getId(), new MeteredUse(UsageKind::Sms, 1, 'NG'));
    }

    #[Test]
    public function aTextNotYetHandedOverWaitsForCreditsAndOneHandedOverKeepsThem(): void
    {
        $this->use(100);
        $meter = self::service(UsageMeter::class);
        $sms = new MeteredUse(UsageKind::Sms, 1, 'NG');
        $gone = $meter->reserve($this->organisation->getId(), $sms);
        $meter->handOff($gone->reservationId);
        $queued = $meter->reserve($this->organisation->getId(), $sms);

        self::mockTime(new DateTimeImmutable('2027-02-05T10:00:00Z'));
        $this->subscription('subscription.canceled', 'canceled');

        self::assertSame($gone->creditsPerUnit, $this->balance());
        self::assertSame([false, true], [$meter->isUnfunded($gone->reservationId), $meter->isUnfunded($queued->reservationId)]);

        $meter->settle($gone->reservationId, 'delivery', $sms);
        self::assertSame(0, $this->balance());
    }

    #[Test]
    public function aTextHandedOverIsPaidFromTheEndedMonthAndNotFromThePack(): void
    {
        $this->use(100);
        $this->bought(1000);
        $meter = self::service(UsageMeter::class);
        $sms = new MeteredUse(UsageKind::Sms, 1, 'NG');
        $gone = $meter->reserve($this->organisation->getId(), $sms);
        $meter->handOff($gone->reservationId);

        self::mockTime(new DateTimeImmutable('2027-02-05T10:00:00Z'));
        $this->subscription('subscription.canceled', 'canceled');
        self::assertSame(1000 + $gone->creditsPerUnit, $this->balance());

        $meter->settle($gone->reservationId, 'delivery', $sms);
        self::assertSame(1000, $this->balance());
    }

    #[Test]
    #[TestWith(['2027-02-03T09:00:00Z', 1112, 1050], 'its month ends later, so the text settles from the ended plan\'s')]
    #[TestWith(['2027-01-20T09:00:00Z', 1062, 1000], 'its month ends sooner, so the text settles from that first')]
    public function aTextAnotherOrganisationHandedOverLeavesThePackAloneToo(string $founded, int $left, int $settled): void
    {
        $this->use(100);
        $this->bought(1000);
        $second = $this->pooled($founded);
        $meter = self::service(UsageMeter::class);
        $sms = new MeteredUse(UsageKind::Sms, 1, 'NG');
        $gone = $meter->reserve($second->getId(), $sms);
        $meter->handOff($gone->reservationId);
        self::assertSame(62, $gone->creditsPerUnit);

        self::mockTime(new DateTimeImmutable('2027-02-05T10:00:00Z'));
        $this->subscription('subscription.canceled', 'canceled');
        self::assertSame($left, $this->balance());

        $meter->settle($gone->reservationId, 'delivery', $sms);
        self::assertSame($settled, $this->balance());
    }

    #[Test]
    public function anotherOrganisationOnTheAccountKeepsItsOwnMonth(): void
    {
        $this->pooled('2027-02-03T09:00:00Z');
        self::assertSame(1550, $this->balance());

        self::mockTime(new DateTimeImmutable('2027-02-05T10:00:00Z'));
        $this->subscription('subscription.canceled', 'canceled');

        self::assertSame(100, $this->balance(), 'each organisation is on Free now, with its own 50');
    }

    #[Test]
    public function aMonthBegunBeforePaddleSaysThePlanEndedIsCutToFreesToo(): void
    {
        self::mockTime(new DateTimeImmutable('2027-02-28T09:00:30Z'));
        self::service(IncludedCredits::class)->bringUpToDate();
        self::assertSame(1500, $this->balance());

        self::mockTime(new DateTimeImmutable('2027-02-28T09:01:00Z'));
        $this->subscription('subscription.canceled', 'canceled');

        self::assertSame([['included', 1500], ['lapsed', -1500], ['included', 1500], ['lapsed', -1450]], $this->ledger());
    }

    #[Test]
    public function aMonthBegunAfterThePlanEndedIsFreesWhateverIsStillCached(): void
    {
        self::service(Entitlements::class)->of($this->organisation->getId());
        self::em()->getConnection()->executeStatement('UPDATE subscriptions SET plan = ? WHERE organisation_id = ?', [Plan::Free->value, $this->organisation->getId()->toRfc4122()]);

        self::mockTime(new DateTimeImmutable('2027-02-28T09:00:30Z'));
        self::service(IncludedCredits::class)->bringUpToDate();

        self::assertSame(50, $this->balance());
    }

    #[Test]
    public function aPlanStillRunningKeepsItsMonth(): void
    {
        self::mockTime(new DateTimeImmutable('2027-02-05T10:00:00Z'));
        $this->subscription('subscription.past_due', 'past_due', '2027-01-31T09:00:00Z', '2027-02-28T09:00:00Z');

        self::assertSame(1500, $this->balance());
    }

    private function subscription(string $type, string $status, ?string $startsAt = null, ?string $endsAt = null): void
    {
        $body = Json\encode(['event_id' => 'evt_' . ++$this->event, 'event_type' => $type, 'occurred_at' => Clock\now()->format(\DATE_ATOM), 'data' => [
            'id' => 'sub_1',
            'status' => $status,
            'customer_id' => 'ctm_1',
            'custom_data' => ['organisation_id' => $this->organisation->getId()->toRfc4122(), 'plan' => Plan::Agency->value],
            'current_billing_period' => null === $startsAt ? null : ['starts_at' => $startsAt, 'ends_at' => $endsAt],
        ]]);
        $at = Clock\now()->getTimestamp();
        $this->client->request('POST', '/api/webhooks/paddle', server: ['HTTP_PADDLE_SIGNATURE' => 'ts=' . $at . ';h1=' . \hash_hmac('sha256', $at . ':' . $body, self::SECRET)], content: $body);

        self::assertResponseStatusCodeSame(200);
        self::em()->clear();
    }

    /** A second organisation the same account pays for, founded at `$at`, with its own month begun by 4 February. */
    private function pooled(string $at): Organisation
    {
        self::mockTime(new DateTimeImmutable($at));
        $owner = self::service(UserRepository::class)->find($this->owner->getId());
        self::assertNotNull($owner);
        $second = self::service(OrganisationFounder::class)->found($owner, 'Ire Weddings', 'GB', 'Europe/London');
        self::em()->flush();
        self::em()->getConnection()->executeStatement(
            'UPDATE subscriptions SET billing_account_id = ? WHERE organisation_id = ?',
            [$this->account()->toRfc4122(), $second->getId()->toRfc4122()],
        );
        self::em()->clear();
        self::mockTime(new DateTimeImmutable('2027-02-04T09:00:00Z'));
        self::service(IncludedCredits::class)->bringUpToDate();

        return $second;
    }

    private function use(int $credits): void
    {
        $account = $this->account();
        self::em()->getConnection()->transactional(fn () => self::service(CreditLedger::class)->used($account, $this->organisation->getId(), $credits, 'usage/' . Uuid::v7()->toRfc4122()));
    }

    private function bought(int $credits): void
    {
        self::service(CreditLedger::class)->write($this->account(), $this->organisation->getId(), CreditLedgerKind::Bought, $credits, 'bought/txn_1');
    }

    private function account(): Uuid
    {
        return self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId())->getBillingAccount()->getId();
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
