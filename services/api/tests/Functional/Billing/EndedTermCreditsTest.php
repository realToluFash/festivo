<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Contract\Command\RunContractsCommand;
use App\Domain\Billing\Contract\ContractTerms;
use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Billing\Meter\Exception\ReservationRefused;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Billing\Trial\Command\RunTrialsCommand;
use App\Domain\Billing\Trial\EnterpriseTrials;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Contract;
use App\Entity\Organisation;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\CreditLedgerKind;
use App\Enum\PaymentTerms;
use App\Enum\Plan;
use App\Enum\UsageKind;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OffersEnterpriseTrials;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Type;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\Uid\Uuid;

/** What becomes of a month's 3,000 included credits when an Enterprise trial or a contract's term ends in Free before the month does (sc-220341). Free includes 50. */
final class EndedTermCreditsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OffersEnterpriseTrials;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;
    private Organisation $organisation;

    protected function setUp(): void
    {
        parent::setUp();

        self::mockTime(new DateTimeImmutable('2026-12-11T10:42:00Z'));
        self::offerEnterpriseTrialsNow();
        $this->owner = self::service(UserRegistrar::class)->register('owner@casalumen.test', 'Funmi Adeyemi', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Casa Lumen', 'GB', 'Europe/London');
        self::em()->flush();
    }

    #[Test]
    #[TestWith([0, 50, -2950])]
    #[TestWith([30, 20, -2950])]
    #[TestWith([100, 0, -2900])]
    public function aTrialRunningOutLeavesTheMonthWhatFreeIncludesLessWhatItUsed(int $used, int $left, int $lapsed): void
    {
        $this->startTrial();
        $this->use($used);

        $this->runTrialsAt('2027-01-10T10:41:00Z');
        self::assertSame(3000 - $used, $this->balance());

        $this->runTrialsAt('2027-01-10T10:42:00Z');
        $this->assertCutOnce($used, $left, $lapsed);

        $this->runTrialsAt('2027-01-10T10:43:00Z');
        $this->renewAt('2027-01-10T10:44:00Z');
        $this->assertCutOnce($used, $left, $lapsed);

        $this->assertFreeMonthFollows('2027-01-11T10:42:00Z', $left);
    }

    #[Test]
    #[TestWith([0, 50, -2950])]
    #[TestWith([30, 20, -2950])]
    #[TestWith([100, 0, -2900])]
    public function aTermEndingEarlierThanPlannedLeavesTheMonthWhatFreeIncludesLessWhatItUsed(int $used, int $left, int $lapsed): void
    {
        $this->startContractEndingEarly();
        $this->use($used);

        $this->runContractsAt('2026-12-31T23:00:00Z');
        self::assertSame([Plan::Enterprise, 3000 - $used], [$this->subscription()->getPlan(), $this->balance()]);

        $this->runContractsAt('2027-01-01T00:00:00Z');
        $this->assertCutOnce($used, $left, $lapsed);

        $this->runContractsAt('2027-01-01T01:00:00Z');
        $this->renewAt('2027-01-01T01:01:00Z');
        $this->assertCutOnce($used, $left, $lapsed);

        $this->assertFreeMonthFollows('2027-01-12T00:00:00Z', $left);
    }

    #[Test]
    public function aTrialExtendedIntoItsSecondMonthCountsOnlyThatMonthsUse(): void
    {
        $this->startTrial();
        $this->use(400);
        self::service(EnterpriseTrials::class)->extend($this->organisation(), $this->owner(), 10, 'One more week.');
        self::em()->clear();

        $this->runTrialsAt('2027-01-10T10:42:00Z');
        self::assertSame(2600, $this->balance());
        $this->renewAt('2027-01-11T10:42:00Z');
        $this->use(30);

        $this->runTrialsAt('2027-01-20T10:42:00Z');

        self::assertSame([['included', 3000], ['used', -400], ['lapsed', -2600], ['included', 3000], ['used', -30], ['lapsed', -2950]], $this->ledger());
        self::assertSame([20, '2027-02-11 10:42:00'], [$this->balance(), $this->openUntil()]);
    }

    #[Test]
    public function aMonthFullySpentAddsNoLine(): void
    {
        $this->startTrial();
        $this->use(3000);

        $this->runTrialsAt('2027-01-10T10:42:00Z');

        self::assertSame(Plan::Free, $this->subscription()->getPlan());
        self::assertSame([['included', 3000], ['used', -3000]], $this->ledger());
    }

    #[Test]
    public function aContractAlreadyEndedIsLeftAsItIsWhenItsEndIsProcessedAgain(): void
    {
        $contract = $this->startContractEndingEarly();
        $meter = self::service(UsageMeter::class);
        $gone = $meter->reserve($this->organisation->getId(), new MeteredUse(UsageKind::Sms, 1, 'NG'));
        $meter->handOff($gone->reservationId);
        self::assertGreaterThan(50, $gone->creditsPerUnit);
        $this->runContractsAt('2027-01-01T00:00:00Z');
        $ledger = $this->ledger();
        $meter->release($gone->reservationId);

        self::service(ContractTerms::class)->end(self::em()->find(Contract::class, $contract) ?? self::fail('The contract is gone.'));

        self::assertSame($ledger, $this->ledger());
    }

    #[Test]
    public function aReplacementSavedButNotYetStartedTakesOverAndKeepsTheMonth(): void
    {
        $ending = $this->startContractEndingEarly();
        $this->use(100);
        $replacement = $this->saveContract('2026-12-28', '2027-12-27');

        $this->runContractsAt('2027-01-01T00:00:00Z');

        self::assertSame([Plan::Enterprise, 2900], [$this->subscription()->getPlan(), $this->balance()]);
        self::assertNotNull(self::em()->find(Contract::class, $ending)?->getEndedAt());
        self::assertNotNull(self::em()->find(Contract::class, $replacement->getId())?->getStartedAt());
    }

    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function onASharedAccountBoughtAndSupportCreditsAndTheOtherOrganisationsMonthStay(bool $trial): void
    {
        $second = self::service(OrganisationFounder::class)->found($this->owner(), 'Casa Weddings', 'GB', 'Europe/London');
        self::em()->flush();
        $account = $this->subscription()->getBillingAccount()->getId();
        self::em()->getConnection()->executeStatement('UPDATE subscriptions SET billing_account_id = ? WHERE organisation_id = ?', [$account->toRfc4122(), $second->getId()->toRfc4122()]);
        self::em()->clear();
        $trial ? $this->startTrial() : $this->startContractEndingEarly();
        self::service(CreditLedger::class)->write($account, $this->organisation->getId(), CreditLedgerKind::Bought, 1000, 'bought/txn_1');
        self::service(CreditLedger::class)->write($account, $this->organisation->getId(), CreditLedgerKind::Granted, 200, 'granted/support_1');
        self::assertSame(4250, $this->balance());

        $trial ? $this->runTrialsAt('2027-01-10T10:42:00Z') : $this->runContractsAt('2027-01-01T00:00:00Z');

        self::assertSame(1300, $this->balance());
        self::assertSame(50, self::em()->getConnection()->fetchOne('SELECT amount - used FROM included_credit_grants WHERE organisation_id = ? AND lapsed_at IS NULL', [$second->getId()->toRfc4122()]));
    }

    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function aTextHandedOverSettlesWhileOneStillWaitingAndANewOneWaitForCredits(bool $trial): void
    {
        $trial ? $this->startTrial() : $this->startContractEndingEarly();
        $this->use(100);
        $meter = self::service(UsageMeter::class);
        $sms = new MeteredUse(UsageKind::Sms, 1, 'NG');
        $gone = $meter->reserve($this->organisation->getId(), $sms);
        $meter->handOff($gone->reservationId);
        $queued = $meter->reserve($this->organisation->getId(), $sms);

        $trial ? $this->runTrialsAt('2027-01-10T10:42:00Z') : $this->runContractsAt('2027-01-01T00:00:00Z');

        self::assertSame($gone->creditsPerUnit, $this->balance());
        self::assertSame([false, true], [$meter->isUnfunded($gone->reservationId), $meter->isUnfunded($queued->reservationId)]);
        $meter->settle($gone->reservationId, 'delivery', $sms);
        self::assertSame(0, $this->balance());
        $this->expectException(ReservationRefused::class);
        $meter->reserve($this->organisation->getId(), $sms);
    }

    #[Test]
    public function aContractReplacingATrialKeepsItsMonth(): void
    {
        $this->startTrial();
        $this->use(100);

        self::mockTime(new DateTimeImmutable('2026-12-20T09:00:00Z'));
        $this->startContract('2026-12-20', '2027-12-19');
        $this->runTrialsAt('2027-01-10T10:42:00Z');

        self::assertSame([Plan::Enterprise, 2900], [$this->subscription()->getPlan(), $this->balance()]);
    }

    private function assertCutOnce(int $used, int $left, int $lapsed): void
    {
        self::assertSame(Plan::Free, $this->subscription()->getPlan());
        self::assertSame($left, $this->balance());
        self::assertSame([['included', 3000], ...(0 === $used ? [] : [['used', -$used]]), ['lapsed', $lapsed]], $this->ledger());
    }

    private function assertFreeMonthFollows(string $boundary, int $left): void
    {
        self::assertSame(new DateTimeImmutable($boundary)->format('Y-m-d H:i:s'), $this->openUntil(), 'the month ends when it always would have');
        $before = $this->ledger();

        $this->renewAt($boundary);
        $this->renewAt(new DateTimeImmutable($boundary)->modify('+1 minute')->format(\DATE_ATOM));

        self::assertSame([...$before, ...(0 === $left ? [] : [['lapsed', -$left]]), ['included', 50]], $this->ledger());
        self::assertSame(50, $this->balance());
    }

    private function startTrial(): void
    {
        self::service(EnterpriseTrials::class)->start($this->organisation(), $this->owner(), 'Pilot agreed with Julien.');
        self::em()->clear();
        self::service(IncludedCredits::class)->bringUpToDate();
        self::em()->clear();
    }

    /** A year's term from 12 December, replaced on the 20th by one whose last day is 31 December. */
    private function startContractEndingEarly(): Uuid
    {
        self::mockTime(new DateTimeImmutable('2026-12-12T09:00:00Z'));
        $this->startContract('2026-12-12', '2027-12-11');
        self::service(IncludedCredits::class)->bringUpToDate();
        self::mockTime(new DateTimeImmutable('2026-12-20T09:00:00Z'));

        return $this->startContract('2026-12-20', '2026-12-31');
    }

    private function startContract(string $startsOn, string $endsOn): Uuid
    {
        $contract = $this->saveContract($startsOn, $endsOn);
        self::service(ContractTerms::class)->start($contract);
        self::em()->clear();

        return $contract->getId();
    }

    private function saveContract(string $startsOn, string $endsOn): Contract
    {
        $subscription = $this->subscription();
        $contract = new Contract(
            $subscription->getOrganisation(),
            $subscription->getBillingAccount(),
            $subscription->getCatalogueVersion(),
            new DateTimeImmutable($startsOn),
            new DateTimeImmutable($endsOn),
            249000,
            $subscription->getBillingAccount()->getCurrency(),
            null,
            null,
            PaymentTerms::Net30,
            null,
            ['finance@casalumen.test'],
            $this->owner->getId(),
            'Ana Lima',
            'Agreed with Funmi.',
        );
        self::em()->persist($contract);
        self::em()->flush();

        return $contract;
    }

    private function runTrialsAt(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        self::assertSame(0, self::service(RunTrialsCommand::class)(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())));
        self::em()->clear();
    }

    private function runContractsAt(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        self::assertSame(0, self::service(RunContractsCommand::class)(new SymfonyStyle(new ArrayInput([]), new BufferedOutput())));
        self::em()->clear();
    }

    private function renewAt(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        self::service(IncludedCredits::class)->bringUpToDate();
        self::em()->clear();
    }

    private function use(int $credits): void
    {
        if (0 === $credits) {
            return;
        }

        $account = $this->subscription()->getBillingAccount()->getId();
        self::em()->getConnection()->transactional(fn () => self::service(CreditLedger::class)->used($account, $this->organisation->getId(), $credits, 'usage/' . Uuid::v7()->toRfc4122()));
    }

    private function owner(): User
    {
        return self::em()->find(User::class, $this->owner->getId()) ?? self::fail('The owner is gone.');
    }

    private function organisation(): Organisation
    {
        return self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('The organisation is gone.');
    }

    private function subscription(): Subscription
    {
        self::em()->clear();

        return self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
    }

    private function balance(): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT credit_balance FROM billing_accounts WHERE id = ?', [$this->subscription()->getBillingAccount()->getId()->toRfc4122()]));
    }

    private function openUntil(): string
    {
        return Type\string()->coerce(self::em()->getConnection()->fetchOne('SELECT period_end FROM included_credit_grants WHERE organisation_id = ? AND lapsed_at IS NULL', [$this->organisation->getId()->toRfc4122()]));
    }

    /** @return list<array{0: string, 1: int}> */
    private function ledger(): array
    {
        return Type\vec(Type\shape([0 => Type\string(), 1 => Type\int()]))->coerce(self::em()->getConnection()->fetchAllNumeric('SELECT kind, credits FROM credit_ledger_entries ORDER BY id'));
    }
}
