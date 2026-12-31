<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\Billing\Credits\CreditLedger;
use App\Domain\Billing\Meter\Exception\ReservationRefused;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Organisation\OrganisationFounder;
use App\Enum\CreditLedgerKind;
use App\Enum\UsageKind;
use App\Enum\WhatsAppCategory;
use App\Tests\ApiTestCase;
use App\Tests\Traits\EndsEnterpriseTerms;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** What a message handed over before an Enterprise term ended gives back afterwards: never more than Free's 50 allows (sc-222309). Two parts of a US text hold four credits. */
final class LateHoldReleaseTest extends ApiTestCase
{
    use EndsEnterpriseTerms;

    private const string MIGRATION = 'DoctrineMigrations\Version20261231040000';

    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function aTimedOutTextsCreditsLapseSoTheNextOneKeepsWaiting(bool $trial): void
    {
        $this->started($trial, 100);
        $gone = $this->handOver();
        $this->endTerm($trial);

        self::assertSame([['included', 3000], ['used', -100], ['lapsed', -2896]], $this->ledger());
        $this->assertNothingToSpend();
        self::em()->getConnection()->executeStatement("UPDATE usage_reservations SET handed_off_at = handed_off_at - INTERVAL '30 days'");

        self::assertCount(1, $this->meter()->releaseExpired()->unreported);
        self::assertCount(0, $this->meter()->releaseExpired()->unreported);
        $this->meter()->release($gone);

        self::assertSame([['included', 3000], ['used', -100], ['lapsed', -2896], ['lapsed', -4]], $this->ledger());
        self::assertSame(0, $this->balance());
        $this->assertNothingToSpend();
    }

    /** @return iterable<string, array{0: bool, 1: int, 2: string, 3: int, 4: list<array{0: string, 1: int}>}> */
    public static function ends(): iterable
    {
        foreach (['trial' => true, 'contract' => false] as $name => $trial) {
            yield $name . ', 100 spent, given back' => [$trial, 100, 'release', 0, [['lapsed', -4]]];
            yield $name . ', 100 spent, settled for two' => [$trial, 100, 'two', 0, [['used', -2], ['lapsed', -2]]];
            yield $name . ', 100 spent, a WhatsApp message settled for two' => [$trial, 100, 'whatsapp', 0, [['used', -2], ['lapsed', -2]]];
            yield $name . ', 100 spent, settled in full' => [$trial, 100, 'full', 0, [['used', -4]]];
            yield $name . ', 100 spent, a dearer delivery' => [$trial, 100, 'dearer', 0, [['used', -4]]];
            yield $name . ', 48 spent, given back' => [$trial, 48, 'release', 2, [['lapsed', -2]]];
            yield $name . ', 48 spent, settled for two' => [$trial, 48, 'two', 0, [['used', -2], ['lapsed', -2]]];
            yield $name . ', 48 spent, settled in full' => [$trial, 48, 'full', 0, [['used', -4]]];
            yield $name . ', 20 spent, given back' => [$trial, 20, 'release', 30, []];
            yield $name . ', 20 spent, settled for two' => [$trial, 20, 'two', 28, [['used', -2]]];
        }
    }

    /** @param list<array{0: string, 1: int}> $lines */
    #[Test]
    #[DataProvider('ends')]
    public function whatIsLeftOfTheHoldIsHeldToFreesAllowance(bool $trial, int $used, string $outcome, int $left, array $lines): void
    {
        $this->started($trial, $used);
        $gone = $this->handOver('whatsapp' === $outcome ? new MeteredUse(UsageKind::WhatsApp, 1, 'ES', WhatsAppCategory::Utility) : self::text());
        $this->endTerm($trial);
        $before = $this->ledger();

        foreach ([1, 2] as $_) {
            $this->finish($gone, $outcome);
        }

        self::assertSame([...$before, ...$lines], $this->ledger());
        self::assertSame([$left, $left], [$this->balance(), $this->spendable()]);
    }

    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function givingOneHoldBackLeavesTheOthersFunded(bool $trial): void
    {
        $this->started($trial, 48);
        [$first, $second, $third] = [$this->handOver(), $this->handOver(), $this->handOver()];
        $this->endTerm($trial);
        self::assertSame([12, 0], [$this->balance(), $this->spendable()]);

        $this->meter()->release($first);
        self::assertSame([8, 0], [$this->balance(), $this->spendable()]);
        $this->finish($second, 'full');
        self::assertSame([4, 0], [$this->balance(), $this->spendable()]);
        $this->meter()->release($third);

        self::assertSame(0, $this->balance(), '52 are spent, more than Free includes');
    }

    #[Test]
    #[TestWith([100, 0])]
    #[TestWith([48, 2])]
    #[TestWith([44, 6])]
    #[TestWith([20, 30])]
    public function aForecastThatFreesHoldsCountsOnlyWhatGivingThemBackLeaves(int $used, int $left): void
    {
        $this->started(true, $used);
        $holds = [$this->handOver(), $this->handOver(), $this->handOver()];
        $this->endTerm(true);

        $forecast = $this->meter()->forecast($this->organisation->getId(), Vec\fill(20, self::text(1)), $holds);

        foreach ($holds as $hold) {
            $this->meter()->release($hold);
        }

        self::assertSame([$left, $left], [$forecast->credits, $this->spendable()]);
    }

    #[Test]
    #[TestWith([true, true])]
    #[TestWith([true, false])]
    #[TestWith([false, true])]
    #[TestWith([false, false])]
    public function aHoldThatOutlivesItsMonthAddsNothingToTheNext(bool $trial, bool $settled): void
    {
        $this->started($trial, 48);
        $gone = $this->handOver();
        $this->endTerm($trial);
        $this->renewAt('2027-01-12T10:42:00Z');
        self::assertSame([54, 50], [$this->balance(), $this->spendable()]);
        $before = $this->ledger();

        $this->finish($gone, $settled ? 'two' : 'release');

        self::assertSame([...$before, ...($settled ? [['used', -2], ['lapsed', -2]] : [['lapsed', -4]])], $this->ledger());
        self::assertSame([50, 50], [$this->balance(), $this->spendable()]);
        $this->renewAt('2027-01-12T10:43:00Z');
        self::assertSame(50, $this->balance(), 'the month grants its 50 once');
    }

    #[Test]
    public function aHoldOfAFreeMonthThatClosedAddsNothingToTheNext(): void
    {
        $this->renewAt('2026-12-11T10:42:00Z');
        $gone = $this->handOver();
        $this->renewAt('2027-01-11T10:42:00Z');
        self::assertSame([54, 50], [$this->balance(), $this->spendable()]);

        $this->meter()->release($gone);

        self::assertSame([50, 50], [$this->balance(), $this->spendable()]);
    }

    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function boughtSupportAndAnotherOrganisationsCreditsKeepTheirOwnTerms(bool $trial): void
    {
        $second = self::service(OrganisationFounder::class)->found($this->owner(), 'Casa Weddings', 'GB', 'Europe/London');
        self::em()->flush();
        $account = $this->subscription()->getBillingAccount()->getId();
        $this->started($trial, 100);
        $gone = $this->handOver();
        $this->endTerm($trial);
        self::service(CreditLedger::class)->write($account, $this->organisation->getId(), CreditLedgerKind::Bought, 1000, 'bought/txn_1');
        self::service(CreditLedger::class)->write($account, $this->organisation->getId(), CreditLedgerKind::Granted, 200, 'granted/support_1');
        self::em()->getConnection()->executeStatement('UPDATE subscriptions SET billing_account_id = ? WHERE organisation_id = ?', [$account->toRfc4122(), $second->getId()->toRfc4122()]);
        self::em()->clear();

        $paidByPack = $this->handOver();
        $this->finish($paidByPack, 'full');
        self::assertSame([1200, 1196], [$this->balance(), $this->spendable()], 'the ended month keeps its four for the text handed over first');
        $given = $this->handOver();
        $this->meter()->release($given);
        self::assertSame([1200, 1196], [$this->balance(), $this->spendable()], 'a hold on the pack gives the pack its credits back');

        $this->meter()->release($gone);

        self::assertSame([1196, 1196], [$this->balance(), $this->spendable()]);
    }

    #[Test]
    public function anotherOrganisationsMonthThatPaysForAHoldHasItsCreditsBack(): void
    {
        $second = self::service(OrganisationFounder::class)->found($this->owner(), 'Casa Weddings', 'GB', 'Europe/London');
        self::em()->flush();
        $account = $this->subscription()->getBillingAccount()->getId();
        self::em()->getConnection()->executeStatement('UPDATE subscriptions SET billing_account_id = ? WHERE organisation_id = ?', [$account->toRfc4122(), $second->getId()->toRfc4122()]);
        self::em()->clear();
        $this->started(false, 0);
        self::em()->getConnection()->executeStatement("UPDATE included_credit_grants SET period_end = '2027-01-05 00:00:00' WHERE organisation_id = ?", [$second->getId()->toRfc4122()]);
        $gone = $this->handOver();
        $this->endTerm(false);
        self::assertSame([100, 96], [$this->balance(), $this->spendable()]);

        $this->meter()->release($gone);

        self::assertSame([100, 100], [$this->balance(), $this->spendable()]);
    }

    #[Test]
    #[TestWith([100, false, 0])]
    #[TestWith([48, false, 2])]
    #[TestWith([100, true, 50])]
    public function aHoldMadeBeforeThisShippedIsHeldToTheAllowanceToo(int $used, bool $monthClosed, int $left): void
    {
        $this->started(true, $used);
        $gone = $this->handOver();
        $this->endTerm(true);

        if ($monthClosed) {
            $this->renewAt('2027-01-12T10:42:00Z');
        }

        self::em()->getConnection()->executeStatement('ALTER TABLE included_credit_grants DROP kept_amount');
        self::em()->getConnection()->executeStatement('DROP TABLE included_credit_holds');
        $this->migrate();
        $this->meter()->release($gone);

        self::assertSame([$left, $left], [$this->balance(), $this->spendable()]);
    }

    private function started(bool $trial, int $used): void
    {
        $trial ? $this->startTrial() : $this->startContractEndingEarly();
        $this->use($used);
    }

    private function endTerm(bool $trial): void
    {
        $trial ? $this->runTrialsAt('2027-01-10T10:42:00Z') : $this->runContractsAt('2027-01-01T00:00:00Z');
    }

    private function handOver(?MeteredUse $use = null): Uuid
    {
        $hold = $this->meter()->reserve($this->organisation->getId(), $use ?? self::text());
        self::assertSame(4, $hold->creditUnits * $hold->creditsPerUnit);
        self::assertTrue($this->meter()->handOff($hold->reservationId));

        return $hold->reservationId;
    }

    private function finish(Uuid $hold, string $outcome): void
    {
        $delivered = match ($outcome) {
            'two', 'whatsapp' => self::text(1),
            'full' => self::text(),
            'dearer' => self::text(9),
            default => null,
        };

        if (null !== $delivered) {
            $this->meter()->settle($hold, 'delivery-' . $hold->toRfc4122(), $delivered);
        }

        $this->meter()->release($hold);
    }

    private function assertNothingToSpend(): void
    {
        self::assertSame(0, $this->spendable());

        try {
            $this->meter()->reserve($this->organisation->getId(), new MeteredUse(UsageKind::Sms, 1, 'US'));
            self::fail('A text found credits to go on.');
        } catch (ReservationRefused) {
        }
    }

    private function spendable(): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT credit_balance - credits_held FROM billing_accounts WHERE id = ?', [$this->subscription()->getBillingAccount()->getId()->toRfc4122()]));
    }

    private function meter(): UsageMeter
    {
        return self::service(UsageMeter::class);
    }

    private function migrate(): void
    {
        $factory = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class);
        $migration = $factory->getMigrationRepository()->getMigration(new Version(self::MIGRATION))->getMigration();
        $migration->up(new Schema());

        foreach ($migration->getSql() as $query) {
            self::em()->getConnection()->executeStatement($query->getStatement());
        }

        self::em()->clear();
    }

    /** @param int<1, max> $parts */
    private static function text(int $parts = 2): MeteredUse
    {
        return new MeteredUse(UsageKind::Sms, $parts, 'US');
    }
}
