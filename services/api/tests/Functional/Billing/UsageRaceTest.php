<?php

declare(strict_types=1);

namespace App\Tests\Functional\Billing;

use App\Domain\User\Mail\UserMailer;
use App\Tests\FunctionalTestCase;
use Doctrine\DBAL\DriverManager;
use PHPUnit\Framework\Attributes\Test;
use Psl\Async;
use Psl\DateTime\Duration;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** sc-3929: two organisations on one billing account reserving its last credits at the same moment, each in its own process: one is held, the other refused. */
final class UsageRaceTest extends FunctionalTestCase
{
    private const string SETUP = __DIR__ . '/../../Fixtures/Concurrency/usage-race-setup.php';

    private const string RESERVE = __DIR__ . '/../../Fixtures/Concurrency/usage-race.php';

    private const string HAND_OFF = __DIR__ . '/../../Fixtures/Concurrency/usage-handoff-race.php';

    /** @var ?array{userId: string, address: string, organisations: list<string>, accounts: list<string>} */
    private ?array $made = null;

    protected function tearDown(): void
    {
        if (null !== $this->made) {
            $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
            $mail = ['person' => Json\encode(['only' => [UserMailer::person($this->made['address'])->toRfc4122()]])];
            $elsewhere->executeStatement('DELETE FROM notification_deliveries WHERE scheduled_notification_id IN (SELECT id FROM scheduled_notifications WHERE audience @> CAST(:person AS jsonb))', $mail);
            $elsewhere->executeStatement('DELETE FROM scheduled_notifications WHERE audience @> CAST(:person AS jsonb)', $mail);
            $elsewhere->executeStatement('DELETE FROM usage_reservations WHERE billing_account_id = ?', [$this->made['accounts'][0]]);
            $elsewhere->executeStatement('DELETE FROM audit_entries WHERE actor_id = ? OR subject_id IN (?, ?, ?)', [$this->made['userId'], $this->made['userId'], ...$this->made['organisations']]);

            foreach ($this->made['organisations'] as $organisation) {
                $elsewhere->executeStatement('DELETE FROM organisations WHERE id = ?', [$organisation]);
            }

            foreach ($this->made['accounts'] as $account) {
                $elsewhere->executeStatement('DELETE FROM billing_accounts WHERE id = ?', [$account]);
            }

            $elsewhere->executeStatement('DELETE FROM users WHERE id = ?', [$this->made['userId']]);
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
        $deadline = \microtime(true) + 45;

        while (0 === (int) $elsewhere->fetchOne("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND query LIKE '%FROM billing_accounts%FOR UPDATE%' AND pid <> pg_backend_pid()")) {
            if (\microtime(true) > $deadline) {
                $elsewhere->rollBack();
                self::fail('the release never came to wait on the account lock');
            }

            Async\sleep(Duration::milliseconds(50));
            $elsewhere->executeQuery('SELECT pg_stat_clear_snapshot()');
        }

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
