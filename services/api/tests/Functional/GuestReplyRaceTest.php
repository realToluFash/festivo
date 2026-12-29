<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Billing\UnpaidForAccountRemover;
use App\Domain\Messaging\GuestReplies\GuestRepliesItem;
use App\Domain\Messaging\GuestReplies\GuestRepliesPush;
use App\Domain\Messaging\GuestReplies\GuestRepliesSummary;
use App\Tests\FunctionalTestCase;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use Override;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Async;
use Psl\DateTime\Duration;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;

/** Two guests of one event at the same moment, each in its own process (sc-209144): both are answered, and the hosts' one push covers both replies. */
final class GuestReplyRaceTest extends FunctionalTestCase
{
    private const string SETUP = __DIR__ . '/../Fixtures/Concurrency/guest-reply-race-setup.php';

    private const string REQUEST = __DIR__ . '/../Fixtures/Concurrency/guest-reply-race.php';

    /** Two processes do not collide on every event, so several fresh ones race at once. */
    private const int EVENTS = 3;

    private const int SECONDS_TO_BOOT = 15;

    /** @var ?array{userId: string, organisationId: string, events: list<array{eventId: string, guests: list<array{id: string, token: string}>}>} */
    private ?array $made = null;

    #[Override]
    protected function tearDown(): void
    {
        if (null !== $this->made) {
            $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
            $ids = ['organisation' => $this->made['organisationId'], 'user' => $this->made['userId']];
            $notifications = 'SELECT id FROM scheduled_notifications WHERE organisation_id = :organisation OR event_id IN (SELECT id FROM events WHERE organisation_id = :organisation) OR audience -> \'conditions\' ->> \'address\' IN (SELECT address FROM email_addresses WHERE user_id = :user)';
            $elsewhere->executeStatement('DELETE FROM notification_deliveries WHERE scheduled_notification_id IN (' . $notifications . ')', $ids);
            $elsewhere->executeStatement('DELETE FROM scheduled_notifications WHERE id IN (' . $notifications . ')', $ids);
            $elsewhere->executeStatement('DELETE FROM audit_entries WHERE actor_id = :user OR subject_id IN (:user, :organisation) OR subject_id IN (SELECT id FROM events WHERE organisation_id = :organisation) OR subject_id IN (SELECT g.id FROM guests g JOIN events e ON e.id = g.event_id WHERE e.organisation_id = :organisation)', $ids);
            $elsewhere->executeStatement('DELETE FROM organisations WHERE id = :organisation', ['organisation' => $ids['organisation']]);
            $elsewhere->executeStatement('DELETE FROM users WHERE id = :user', ['user' => $ids['user']]);
            new UnpaidForAccountRemover($elsewhere)->remove();
            $elsewhere->close();
        }
        parent::tearDown();
    }

    #[Test]
    public function theFirstTwoGuestsReplyingTogetherAreBothSavedAndShareOnePush(): void
    {
        $made = $this->setUpEvents(self::EVENTS);
        $replies = Vec\flat_map($made['events'], static fn (array $event): array => [
            [$event['guests'][0]['token'], 'notComing'],
            [$event['guests'][1]['token'], 'maybe'],
        ]);

        self::assertSame(Vec\map($replies, static fn (array $reply): string => '200 ' . $reply[1]), self::race($replies));

        foreach ($made['events'] as ['eventId' => $eventId, 'guests' => [$first, $second]]) {
            self::assertSame(
                [$first['id'] => 'notComing', $second['id'] => 'maybe'],
                Dict\sort_by_key(Type\dict(Type\string(), Type\nullable(Type\string()))->coerce(self::em()->getConnection()->fetchAllKeyValue('SELECT id, reply FROM guests WHERE event_id = ?', [$eventId]))),
            );
            self::assertSame(2, self::scheduled(GuestRepliesItem::NAME, $eventId));
            self::assertSame(1, self::scheduled(GuestRepliesPush::NAME, $eventId));
            self::assertSame(2, self::repliesSinceThePushBegan($eventId));
        }

        self::assertSame(1, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM scheduled_notifications WHERE type = ? AND organisation_id = ?', [GuestRepliesSummary::NAME, $made['organisationId']])));
    }

    /** The reply queues on the organisation's lock first and the message comes second: a reply holding that lock before its event's row would deadlock with it. */
    #[Test]
    public function aReplyAndAnotherGuestsPageMessageOnTheSameEventAreBothSaved(): void
    {
        $made = $this->setUpEvents(1);
        ['eventId' => $eventId, 'guests' => [$replying, $writing]] = $made['events'][0];
        $holder = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $holder->beginTransaction();
        $holder->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))', ['key' => GuestRepliesSummary::NAME . ':' . $made['organisationId']]);

        try {
            $reply = self::start((string) (\microtime(true) + self::SECONDS_TO_BOOT), 'reply', Json\encode(['token' => $replying['token'], 'answer' => 'notComing']));
            self::waitUntilWaiting($holder, 1);
            $message = self::start((string) (\microtime(true) + self::SECONDS_TO_BOOT), 'messages', Json\encode(['token' => $writing['token'], 'body' => 'Where should I park?']));
            self::waitUntilWaiting($holder, 2);
        } finally {
            $holder->rollBack();
            $holder->close();
        }

        self::assertSame(['200 notComing', '201'], [self::outcome($reply), self::outcome($message)]);
        self::assertSame('notComing', self::em()->getConnection()->fetchOne('SELECT reply FROM guests WHERE id = ?', [$replying['id']]));
        self::assertSame(1, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM inbound_messages WHERE event_id = ?', [$eventId])));
    }

    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function aGuestsOwnReplyAndPageMessageAreBothSaved(bool $messageFirst): void
    {
        ['eventId' => $eventId, 'guests' => [$guest]] = $this->setUpEvents(1)['events'][0];

        self::assertSame(['200 notComing', '201'], self::besideAMessage($eventId, $guest['token'], 'reply', ['answer' => 'notComing'], $messageFirst));
        self::assertSame('notComing', self::em()->getConnection()->fetchOne('SELECT reply FROM guests WHERE id = ?', [$guest['id']]));
        self::assertSame(['Where should I park?'], self::em()->getConnection()->fetchFirstColumn('SELECT body FROM inbound_messages WHERE guest_id = ?', [$guest['id']]));
    }

    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function aReplyIsSavedBesideAMessageRefusedBecauseWritingIsOff(bool $messageFirst): void
    {
        ['eventId' => $eventId, 'guests' => [$guest]] = $this->setUpEvents(1)['events'][0];
        self::commit('UPDATE events SET guests_can_write = false WHERE id = ?', [$eventId]);

        [$reply, $message] = self::besideAMessage($eventId, $guest['token'], 'reply', ['answer' => 'notComing'], $messageFirst);

        self::assertSame('200 notComing', $reply);
        self::assertStringStartsWith('403', $message);
        self::assertSame('notComing', self::em()->getConnection()->fetchOne('SELECT reply FROM guests WHERE id = ?', [$guest['id']]));
        self::assertSame(0, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM inbound_messages WHERE event_id = ?', [$eventId])));
    }

    /** @param array<string, mixed> $body */
    #[Test]
    #[TestWith(['needs', ['needs' => ['diet' => ['vegan']]], 'coming'])]
    #[TestWith(['ask-again', ['when' => 'never', 'on' => null], 'maybe'])]
    public function aGuestsOtherSendsAreSavedBesideTheirPageMessage(string $path, array $body, string $reply): void
    {
        ['eventId' => $eventId, 'guests' => [$guest]] = $this->setUpEvents(1)['events'][0];
        self::commit('UPDATE guests SET reply = ?, replied_at = now() WHERE id = ?', [$reply, $guest['id']]);

        self::assertSame(['200 ' . $reply, '201'], self::besideAMessage($eventId, $guest['token'], $path, $body, messageFirst: true));
    }

    /**
     * Both queue on the event's row in the order asked for: first come, first through.
     *
     * @param array<string, mixed> $body
     *
     * @return array{string, string} what the guest sent, then their page message
     */
    private static function besideAMessage(string $eventId, #[SensitiveParameter] string $token, string $path, array $body, bool $messageFirst): array
    {
        $holder = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $holder->beginTransaction();
        $holder->executeStatement('SELECT 1 FROM events WHERE id = ? FOR UPDATE', [$eventId]);
        $requests = ['sent' => [$path, $body], 'message' => ['messages', ['body' => 'Where should I park?']]];
        $started = [];

        try {
            foreach ($messageFirst ? ['message', 'sent'] : ['sent', 'message'] as $name) {
                [$to, $with] = $requests[$name];
                $started[$name] = self::start('now', $to, Json\encode(['token' => $token, ...$with]));
                self::waitUntilWaiting($holder, Iter\count($started));
            }
        } finally {
            $holder->rollBack();
            $holder->close();
        }

        return [self::outcome($started['sent']), self::outcome($started['message'])];
    }

    /** @param list<string> $parameters */
    private static function commit(string $sql, array $parameters): void
    {
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $elsewhere->executeStatement($sql, $parameters);
        $elsewhere->close();
    }

    /** @return array{userId: string, organisationId: string, events: list<array{eventId: string, guests: list<array{id: string, token: string}>}>} */
    private function setUpEvents(int $events): array
    {
        $out = \shell_exec(\escapeshellcmd('php ' . self::SETUP . ' ' . $events) . ' 2>/dev/null');

        return $this->made = Type\shape([
            'userId' => Type\string(),
            'organisationId' => Type\string(),
            'events' => Type\vec(Type\shape(['eventId' => Type\string(), 'guests' => Type\vec(Type\shape(['id' => Type\string(), 'token' => Type\string()]))])),
        ])->coerce(Json\decode((string) $out));
    }

    /**
     * @param list<array{string, string}> $replies each guest's link token and answer
     *
     * @return list<string> each outcome, in the order given
     */
    private static function race(array $replies): array
    {
        $startAt = (string) (\microtime(true) + self::SECONDS_TO_BOOT);
        $processes = Vec\map($replies, static fn (array $reply): array => self::start($startAt, 'reply', Json\encode(['token' => $reply[0], 'answer' => $reply[1]])));

        $outcomes = Vec\map($processes, self::outcome(...));

        self::assertFalse(Iter\contains($outcomes, 'late'), 'a process missed the instant, so the replies were not parallel');

        return $outcomes;
    }

    /** @param array{resource, array<int, resource>} $process */
    private static function outcome(array $process): string
    {
        [$handle, $pipes] = $process;
        $out = Str\trim((string) \stream_get_contents($pipes[1]));
        \fclose($pipes[1]);
        \proc_close($handle);

        return $out;
    }

    /** Until this many of the database's other connections are stopped on a lock, which puts the requests in a known order. */
    private static function waitUntilWaiting(Connection $holder, int $count): void
    {
        $giveUpAt = \microtime(true) + 40;
        do {
            Async\sleep(Duration::milliseconds(100));
            // A transaction keeps its first look at pg_stat_activity until told to look again.
            $holder->executeStatement('SELECT pg_stat_clear_snapshot()');
            $waiting = Type\int()->coerce($holder->fetchOne("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"));
        } while ($waiting < $count && \microtime(true) < $giveUpAt);

        self::assertSame($count, $waiting, 'the requests are waiting on a lock');
    }

    /** @return array{0: resource, 1: array<int, resource>} */
    private static function start(string $startAt, string $path, string $body): array
    {
        $handle = \proc_open(['php', self::REQUEST, $startAt, $path, $body], [1 => ['pipe', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
        self::assertIsResource($handle);

        return [$handle, $pipes];
    }

    private static function scheduled(string $type, string $event): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM scheduled_notifications WHERE type = ? AND event_id = ?', [$type, $event]));
    }

    private static function repliesSinceThePushBegan(string $event): int
    {
        $connection = self::em()->getConnection();
        $from = new DateTimeImmutable(Type\string()->coerce($connection->fetchOne("SELECT payload->>'from' FROM scheduled_notifications WHERE type = ? AND event_id = ?", [GuestRepliesPush::NAME, $event])));

        return Type\int()->coerce($connection->fetchOne('SELECT count(*) FROM guest_reply_changes WHERE event_id = ? AND created_at >= ?', [$event, $from->format('Y-m-d H:i:s')]));
    }
}
