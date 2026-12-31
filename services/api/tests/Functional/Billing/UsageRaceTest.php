<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\User\Mail\UserMailer;
use App\Enum\PaymentTerms;
use App\Tests\FunctionalTestCase;
use Closure;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Async;
use Psl\DateTime\Duration;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Uid\Uuid;

/** sc-3929: two organisations on one billing account reserving its last credits at the same moment, each in its own process: one is held, the other refused. */
final class UsageRaceTest extends FunctionalTestCase
{
    private const string SETUP = __DIR__ . '/../../Fixtures/Concurrency/usage-race-setup.php';

    private const string RESERVE = __DIR__ . '/../../Fixtures/Concurrency/usage-race.php';

    private const string HAND_OFF = __DIR__ . '/../../Fixtures/Concurrency/usage-handoff-race.php';

    private const string CONSOLE = __DIR__ . '/../../../bin/console';

    private const string ADJUST = __DIR__ . '/../../Fixtures/Concurrency/pack-adjustment-race.php';

    /** @var ?array{userId: string, address: string, organisations: list<string>, accounts: list<string>} */
    private ?array $made = null;

    protected function tearDown(): void
    {
        $made = $this->made;

        if (null !== $made) {
            $transaction = $this->transaction();
            $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
            $mail = ['person' => Json\encode(['only' => [UserMailer::person($made['address'])->toRfc4122()]])];
            $elsewhere->executeStatement('DELETE FROM notification_deliveries WHERE scheduled_notification_id IN (SELECT id FROM scheduled_notifications WHERE audience @> CAST(:person AS jsonb))', $mail);
            $elsewhere->executeStatement('DELETE FROM scheduled_notifications WHERE audience @> CAST(:person AS jsonb)', $mail);
            $elsewhere->executeStatement('DELETE FROM usage_reservations WHERE billing_account_id = ?', [$made['accounts'][0]]);
            $elsewhere->executeStatement('DELETE FROM audit_entries WHERE actor_id = ? OR subject_id IN (?, ?, ?)', [$made['userId'], $made['userId'], ...$made['organisations']]);

            $elsewhere->executeStatement('DELETE FROM credit_pack_adjustments WHERE transaction_ref = ?', [$transaction]);
            $elsewhere->executeStatement('DELETE FROM provider_events WHERE event_id LIKE ?', [$transaction . '%']);

            foreach ($made['organisations'] as $organisation) {
                $elsewhere->executeStatement('DELETE FROM organisations WHERE id = ?', [$organisation]);
            }

            foreach ($made['accounts'] as $account) {
                $elsewhere->executeStatement('DELETE FROM billing_accounts WHERE id = ?', [$account]);
            }

            $elsewhere->executeStatement('DELETE FROM users WHERE id = ?', [$made['userId']]);
            $elsewhere->close();
            $this->made = null;
        }

        parent::tearDown();
    }

    #[Test]
    public function twoOrganisationsReservingOneAccountsLastCreditsTogetherHoldThemOnce(): void
    {
        $out = \shell_exec(\escapeshellcmd('php ' . self::SETUP) . ' 2>/dev/null');
        $this->made = Type\shape(['userId' => Type\string(), 'address' => Type\string(), 'organisations' => Type\vec(Type\string()), 'accounts' => Type\vec(Type\string())])->coerce(Json\decode((string) $out));

        // Long enough for every process to boot its kernel before the instant they all reserve at.
        $startAt = (string) (\microtime(true) + 15);
        $processes = Vec\map($this->made['organisations'], static fn (string $organisation): array => self::start($startAt, $organisation));
        $answers = Vec\sort(Vec\map($processes, static function (array $process): string {
            [$handle, $pipes] = $process;
            $out = Str\trim((string) \stream_get_contents($pipes[1]));
            \fclose($pipes[1]);
            \proc_close($handle);

            return $out;
        }));

        self::assertFalse(Iter\contains($answers, 'late'), 'a process missed the instant, so the reservations were not parallel');
        self::assertSame(['held', 'refused'], $answers);
        self::assertSame(
            ['credit_balance' => 62, 'credits_held' => 62],
            Type\shape(['credit_balance' => Type\int(), 'credits_held' => Type\int()])->coerce(self::em()->getConnection()->fetchAssociative('SELECT credit_balance, credits_held FROM billing_accounts WHERE id = ?', [$this->made['accounts'][0]])),
        );
    }

    /** sc-127811: the 24-hour release and the hand-off of the message on one hold, at the same instant: exactly one of them happens. */
    #[Test]
    public function theReleaseAndAHandOffRacingOnOneHoldLetExactlyOneOfThemHappen(): void
    {
        $hold = $this->holdOneSmsPastItsTwentyFourHours();

        $startAt = (string) (\microtime(true) + 15);
        $answers = Vec\map([self::startOn(self::HAND_OFF, 'hand-off', $startAt, $hold), self::startOn(self::HAND_OFF, 'release', $startAt)], self::answer(...));

        self::assertFalse(Iter\contains($answers, 'late'), 'a process missed the instant, so the two were not parallel');
        self::assertContains($answers, [['handed', 'kept'], ['stopped', 'released']]);
        self::assertSame(
            ['credit_balance' => 62, 'credits_held' => 'handed' === $answers[0] ? 62 : 0],
            Type\shape(['credit_balance' => Type\int(), 'credits_held' => Type\int()])->coerce(self::em()->getConnection()->fetchAssociative('SELECT credit_balance, credits_held FROM billing_accounts WHERE id = ?', [$this->accountId()])),
        );
    }

    /** The race's own setup, with no hand-off beside it: the release takes the hold, so the race above has a release to lose. */
    #[Test]
    public function theReleaseRunAloneTakesTheHoldTheRaceIsOver(): void
    {
        $this->holdOneSmsPastItsTwentyFourHours();

        self::assertSame('released', self::answer(self::startOn(self::HAND_OFF, 'release', (string) (\microtime(true) + 15))));
        self::assertSame(
            ['credit_balance' => 62, 'credits_held' => 0],
            Type\shape(['credit_balance' => Type\int(), 'credits_held' => Type\int()])->coerce(self::em()->getConnection()->fetchAssociative('SELECT credit_balance, credits_held FROM billing_accounts WHERE id = ?', [$this->accountId()])),
        );
    }

    /** sc-136460: the channel settles a month-old handed-off hold in full after the 30-day release read it and before it took the lock, so the release finds nothing left and leaves it. */
    #[Test]
    public function aHoldSettledInFullWhileTheThirtyDayReleaseWaitsOnItsLockIsLeftAsItIs(): void
    {
        $hold = $this->holdOneSmsPastItsTwentyFourHours();
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $elsewhere->executeStatement("UPDATE usage_reservations SET reserved_at = reserved_at - INTERVAL '31 days', handed_off_at = reserved_at - INTERVAL '30 days' WHERE id = ?", [$hold]);
        $elsewhere->beginTransaction();
        $elsewhere->executeQuery('SELECT 1 FROM billing_accounts WHERE id = ? FOR UPDATE', [$this->accountId()]);

        $release = self::startOn(self::HAND_OFF, 'release-handed-off', (string) (\microtime(true) + 15));
        self::untilWaiting($elsewhere, 1);

        $elsewhere->executeStatement('UPDATE billing_accounts SET credit_balance = credit_balance - 62, credits_held = credits_held - 62 WHERE id = ?', [$this->accountId()]);
        $elsewhere->executeStatement('UPDATE usage_reservations SET credit_units_held = 0, included_held = 0 WHERE id = ?', [$hold]);
        $elsewhere->commit();

        self::assertSame('kept', self::answer($release));
        self::assertNull($elsewhere->fetchOne('SELECT released_at FROM usage_reservations WHERE id = ?', [$hold]));
        self::assertSame(
            ['credit_balance' => 0, 'credits_held' => 0],
            Type\shape(['credit_balance' => Type\int(), 'credits_held' => Type\int()])->coerce($elsewhere->fetchAssociative('SELECT credit_balance, credits_held FROM billing_accounts WHERE id = ?', [$this->accountId()])),
        );
        $elsewhere->close();
    }

    /** sc-201663: Paddle's two deliveries of one adjustment, together: both are taken, and the pack changes once. */
    #[Test]
    #[TestWith(['refund', 0, [['bought', 1000], ['refunded', -1000]]])]
    #[TestWith(['chargeback', 0, [['bought', 1000], ['reversed', -1000]]])]
    #[TestWith(['chargeback_reverse', 1000, [['bought', 1000], ['reversed', -1000], ['restored', 1000]]])]
    public function oneAdjustmentHeardTwiceAtOnceChangesThePackOnce(string $action, int $left, array $lines): void
    {
        $this->buyPack();

        if ('chargeback_reverse' === $action) {
            self::assertSame('applied', self::answer($this->adjust(1, 'chargeback', 'adj_1')));
        }

        $answers = $this->whileTheAccountIsLocked(fn (): array => $this->adjust(2, $action, 'adj_2'), fn (): array => $this->adjust(3, $action, 'adj_2'));

        self::assertSame(['applied', 'applied'], $answers);
        self::assertSame([$left, 0], $this->balanceAndHeld());
        self::assertSame($lines, self::em()->getConnection()->fetchAllNumeric('SELECT kind, credits FROM credit_ledger_entries WHERE billing_account_id = ? ORDER BY id', [$this->accountId()]));
        self::assertSame(1, self::em()->getConnection()->fetchOne("SELECT count(*) FROM credit_pack_adjustments WHERE transaction_ref = ? AND adjustment_ref LIKE '%adj_2'", [$this->transaction()]));
    }

    /** sc-201663: whichever has the account first, a message goes only on credits its pack still has. */
    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function aRefundAndAHandOffTogetherLeaveTheMessageItsCreditsOrStopIt(bool $refundFirst): void
    {
        $this->buyPack();
        $hold = Str\trim((string) \shell_exec(\escapeshellcmd('php ' . self::ADJUST . ' hold ' . $this->organisationId()) . ' 2>/dev/null'));
        $refund = fn (): array => $this->adjust(1, 'refund', 'adj_1');
        $handOff = static fn (): array => self::startOn(self::ADJUST, 'hand-off', $hold);

        $answers = $refundFirst ? $this->whileTheAccountIsLocked($refund, $handOff) : $this->whileTheAccountIsLocked($handOff, $refund);

        self::assertSame($refundFirst ? ['applied', 'stopped'] : ['handed', 'applied'], $answers);
        self::assertSame($refundFirst ? [0, 0] : [62, 62], $this->balanceAndHeld());
        self::assertSame($refundFirst, null !== self::em()->getConnection()->fetchOne('SELECT unfunded_at FROM usage_reservations WHERE id = ?', [$hold]));
    }

    /** sc-201663: a month due while its plan's end has the account waits, then begins with what Free includes. */
    #[Test]
    public function aMonthRenewedWhileItsPlanEndsBeginsWithFreesCredits(): void
    {
        $out = \shell_exec(\escapeshellcmd('php ' . self::SETUP) . ' 2>/dev/null');
        $this->made = Type\shape(['userId' => Type\string(), 'address' => Type\string(), 'organisations' => Type\vec(Type\string()), 'accounts' => Type\vec(Type\string())])->coerce(Json\decode((string) $out));
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $elsewhere->executeStatement("UPDATE subscriptions SET plan = 'agency' WHERE organisation_id = ?", [$this->organisationId()]);
        $elsewhere->beginTransaction();
        $elsewhere->executeQuery('SELECT 1 FROM billing_accounts WHERE id = ? FOR UPDATE', [$this->accountId()]);

        $renewal = self::startOn(self::CONSOLE, 'app:credits:renew-included', '--env=test');
        self::untilWaiting($elsewhere, 1);

        $elsewhere->executeStatement("UPDATE subscriptions SET plan = 'free' WHERE organisation_id = ?", [$this->organisationId()]);
        $elsewhere->commit();
        $elsewhere->close();
        self::answer($renewal);

        self::assertSame([50], self::em()->getConnection()->fetchFirstColumn('SELECT amount FROM included_credit_grants WHERE organisation_id = ?', [$this->organisationId()]));
    }

    /** sc-220349: two events of one activation and the minute's renewal, together: one opening grant, whichever has the account first. */
    #[Test]
    #[TestWith([true, [['included', 50], ['lapsed', -50], ['included', 500]]])]
    #[TestWith([false, [['included', 500]]])]
    public function aPlanStartingTwiceBesideTheRenewalOpensOneMonth(bool $renewalFirst, array $lines): void
    {
        $out = \shell_exec(\escapeshellcmd('php ' . self::SETUP) . ' 2>/dev/null');
        $this->made = Type\shape(['userId' => Type\string(), 'address' => Type\string(), 'organisations' => Type\vec(Type\string()), 'accounts' => Type\vec(Type\string())])->coerce(Json\decode((string) $out));
        $renewal = static fn (): array => self::startOn(self::CONSOLE, 'app:credits:renew-included', '--env=test');
        $created = fn (): array => self::startOn(self::ADJUST, 'start', $this->transaction() . '.1', 'subscription.created', $this->organisationId());
        $activated = fn (): array => self::startOn(self::ADJUST, 'start', $this->transaction() . '.2', 'subscription.activated', $this->organisationId());

        $answers = $renewalFirst ? $this->whileTheAccountIsLocked($renewal, $created, $activated) : $this->whileTheAccountIsLocked($created, $activated, $renewal);

        self::assertCount(2, Vec\filter($answers, static fn (string $answer): bool => 'started' === $answer));
        self::assertSame($lines, self::em()->getConnection()->fetchAllNumeric('SELECT kind, credits FROM credit_ledger_entries WHERE organisation_id = ? ORDER BY id', [$this->organisationId()]));
        self::assertSame(1, self::em()->getConnection()->fetchOne('SELECT count(*) FROM included_credit_grants WHERE organisation_id = ? AND lapsed_at IS NULL', [$this->organisationId()]));
    }

    /** sc-220341: a term replaced (or started and ended) by someone else while the contracts run waits for its subscription is left as it now is. */
    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function aTermDoneWithWhileTheContractsRunWaitsIsLeftAsItIs(bool $ending): void
    {
        $out = \shell_exec(\escapeshellcmd('php ' . self::SETUP) . ' 2>/dev/null');
        $this->made = Type\shape(['userId' => Type\string(), 'address' => Type\string(), 'organisations' => Type\vec(Type\string()), 'accounts' => Type\vec(Type\string())])->coerce(Json\decode((string) $out));
        $plan = $ending ? 'enterprise' : 'free';
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $elsewhere->executeStatement('UPDATE subscriptions SET plan = ? WHERE organisation_id = ?', [$plan, $this->organisationId()]);
        $elsewhere->executeStatement(
            <<<'SQL'
                INSERT INTO contracts (id, organisation_id, billing_account_id, catalogue_version_id, starts_on, ends_on, price, currency, payment_terms, billing_contacts, agent_id, agent_name, reason, started_at, created_at, updated_at)
                SELECT gen_random_uuid(), organisation_id, billing_account_id, catalogue_version_id, CURRENT_DATE - 60, CURRENT_DATE + CAST(:last AS integer), 249000, 'EUR', :terms, '[]', :agent, 'Ana Lima', 'Agreed.', CAST(:started AS timestamp), now(), now()
                FROM subscriptions WHERE organisation_id = :organisation
                SQL,
            ['last' => $ending ? -5 : 300, 'terms' => PaymentTerms::Net30->value, 'agent' => Uuid::v7()->toRfc4122(), 'started' => $ending ? '2026-01-01 00:00:00' : null, 'organisation' => $this->organisationId()],
        );
        $elsewhere->beginTransaction();
        $elsewhere->executeQuery('SELECT 1 FROM subscriptions WHERE organisation_id = ? FOR UPDATE', [$this->organisationId()]);

        $run = self::startOn(self::CONSOLE, 'app:billing:contracts', '--env=test');
        self::untilWaiting($elsewhere, 1);

        $elsewhere->executeStatement('UPDATE contracts SET started_at = now(), ended_at = now() WHERE organisation_id = ?', [$this->organisationId()]);
        $elsewhere->commit();
        $elsewhere->close();
        self::assertSame('Contracts run.', self::answer($run));

        self::assertSame($plan, self::em()->getConnection()->fetchOne('SELECT plan FROM subscriptions WHERE organisation_id = ?', [$this->organisationId()]));
        self::assertSame(0, self::em()->getConnection()->fetchOne('SELECT count(*) FROM subscription_changes c JOIN subscriptions s ON s.id = c.subscription_id WHERE s.organisation_id = ?', [$this->organisationId()]));
    }

    /** sc-222309: an ended month's hold given back twice beside a waiting text's retry, in either order: its credits lapse once and the text finds none. */
    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function anEndedMonthsHoldGivenBackBesideARetryLapsesOnceAndSendsNothing(bool $releaseFirst): void
    {
        $hold = $this->holdOneSmsPastItsTwentyFourHours();
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $grant = Uuid::v7()->toRfc4122();
        $elsewhere->executeStatement("UPDATE usage_reservations SET handed_off_at = reserved_at - INTERVAL '30 days' WHERE id = ?", [$hold]);
        $elsewhere->executeStatement(
            "INSERT INTO included_credit_grants (id, billing_account_id, organisation_id, period_start, period_end, amount, used, kept_amount) VALUES (?, ?, ?, now() - INTERVAL '9 days', now() + INTERVAL '9 days', 162, 100, 50)",
            [$grant, $this->accountId(), $this->organisationId()],
        );
        $elsewhere->executeStatement('INSERT INTO included_credit_holds (reservation_id, included_credit_grant_id, credits) VALUES (?, ?, 62)', [$hold, $grant]);
        $elsewhere->close();
        $release = static fn (): array => self::startOn(self::HAND_OFF, 'release-handed-off', (string) (\microtime(true) + 5));
        $retry = fn (): array => self::start((string) (\microtime(true) + 5), $this->organisationId());

        $answers = $releaseFirst ? $this->whileTheAccountIsLocked($release, $release, $retry) : $this->whileTheAccountIsLocked($retry, $release, $release);

        self::assertSame($releaseFirst ? ['released', 'kept', 'refused'] : ['refused', 'released', 'kept'], $answers);
        self::assertSame([0, 0], $this->balanceAndHeld());
        self::assertSame([['lapsed', -62]], self::em()->getConnection()->fetchAllNumeric('SELECT kind, credits FROM credit_ledger_entries WHERE billing_account_id = ? ORDER BY id', [$this->accountId()]));
    }

    /** A pack of 1,000 credits on an account with no others. */
    private function buyPack(): void
    {
        $out = \shell_exec(\escapeshellcmd('php ' . self::SETUP) . ' 2>/dev/null');
        $this->made = Type\shape(['userId' => Type\string(), 'address' => Type\string(), 'organisations' => Type\vec(Type\string()), 'accounts' => Type\vec(Type\string())])->coerce(Json\decode((string) $out));
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $elsewhere->executeStatement('UPDATE billing_accounts SET credit_balance = 0 WHERE id = ?', [$this->accountId()]);
        $elsewhere->close();
        self::assertSame('', self::answer(self::startOn(self::ADJUST, 'buy', $this->organisationId(), $this->transaction())));
        self::assertSame([1000, 0], $this->balanceAndHeld());
    }

    /**
     * Each starts once the one before it is waiting, so they take the account in this order.
     *
     * @param Closure(): array{0: resource, 1: array<int, resource>} ...$starts
     *
     * @return list<string>
     */
    private function whileTheAccountIsLocked(Closure ...$starts): array
    {
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $elsewhere->beginTransaction();
        $elsewhere->executeQuery('SELECT 1 FROM billing_accounts WHERE id = ? FOR UPDATE', [$this->accountId()]);
        $processes = [];

        foreach ($starts as $start) {
            $processes[] = $start();
            self::untilWaiting($elsewhere, Iter\count($processes));
        }

        $elsewhere->commit();
        $elsewhere->close();

        return Vec\map($processes, self::answer(...));
    }

    private static function untilWaiting(Connection $elsewhere, int $processes): void
    {
        $deadline = \microtime(true) + 45;

        while ($processes > (int) $elsewhere->fetchOne("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database() AND pid <> pg_backend_pid()")) {
            if (\microtime(true) > $deadline) {
                $elsewhere->rollBack();
                self::fail('the process never came to wait on a lock');
            }

            Async\sleep(Duration::milliseconds(50));
            $elsewhere->executeQuery('SELECT pg_stat_clear_snapshot()');
        }
    }

    /** @return array{0: resource, 1: array<int, resource>} */
    private function adjust(int $event, string $action, string $adjustment): array
    {
        return self::startOn(self::ADJUST, 'adjust', $this->transaction() . '.' . $event, $this->transaction() . $adjustment, $action, $this->transaction());
    }

    /** @return array{0: int, 1: int} */
    private function balanceAndHeld(): array
    {
        return Type\shape([0 => Type\int(), 1 => Type\int()])->coerce(self::em()->getConnection()->fetchNumeric('SELECT credit_balance, credits_held FROM billing_accounts WHERE id = ?', [$this->accountId()]));
    }

    private function transaction(): string
    {
        return 'txn_' . $this->organisationId();
    }

    private function organisationId(): string
    {
        self::assertNotNull($this->made);

        return $this->made['organisations'][0];
    }

    private function holdOneSmsPastItsTwentyFourHours(): string
    {
        $out = \shell_exec(\escapeshellcmd('php ' . self::SETUP) . ' 2>/dev/null');
        $this->made = Type\shape(['userId' => Type\string(), 'address' => Type\string(), 'organisations' => Type\vec(Type\string()), 'accounts' => Type\vec(Type\string())])->coerce(Json\decode((string) $out));

        return Str\trim((string) \shell_exec(\escapeshellcmd('php ' . self::HAND_OFF . ' hold ' . $this->made['organisations'][0]) . ' 2>/dev/null'));
    }

    private function accountId(): string
    {
        self::assertNotNull($this->made);

        return $this->made['accounts'][0];
    }

    /** @param array{0: resource, 1: array<int, resource>} $process */
    private static function answer(array $process): string
    {
        [$handle, $pipes] = $process;
        $out = Str\trim((string) \stream_get_contents($pipes[1]));
        \fclose($pipes[1]);
        \proc_close($handle);

        return $out;
    }

    /** @return array{0: resource, 1: array<int, resource>} */
    private static function start(string ...$arguments): array
    {
        return self::startOn(self::RESERVE, ...$arguments);
    }

    /** @return array{0: resource, 1: array<int, resource>} */
    private static function startOn(string $script, string ...$arguments): array
    {
        $handle = \proc_open(['php', $script, ...$arguments], [1 => ['pipe', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
        self::assertIsResource($handle);

        return [$handle, $pipes];
    }
}
