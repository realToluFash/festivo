<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Billing\UnpaidForAccountRemover;
use App\Domain\Messaging\GuestReplies\GuestRepliesItem;
use App\Domain\Messaging\GuestReplies\GuestRepliesPush;
use App\Domain\Messaging\GuestReplies\GuestRepliesSummary;
use App\Tests\FunctionalTestCase;
use DateTimeImmutable;
use Doctrine\DBAL\DriverManager;
use Override;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** The first two guests of an event replying at the same moment, each in its own process (sc-209144): both are saved, and the hosts' one push covers both. */
final class GuestReplyRaceTest extends FunctionalTestCase
{
    private const string SETUP = __DIR__ . '/../Fixtures/Concurrency/guest-reply-race-setup.php';

    private const string REPLY = __DIR__ . '/../Fixtures/Concurrency/guest-reply-race.php';

    /** Two processes do not collide on every event, so several fresh ones race at once. */
    private const int EVENTS = 3;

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
        $made = $this->setUpEvents();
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
            self::assertSame(2, self::repliesInThePush($eventId));
        }

        self::assertSame(1, Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM scheduled_notifications WHERE type = ? AND organisation_id = ?', [GuestRepliesSummary::NAME, $made['organisationId']])));
    }

    /** @return array{userId: string, organisationId: string, events: list<array{eventId: string, guests: list<array{id: string, token: string}>}>} */
    private function setUpEvents(): array
    {
        $out = \shell_exec(\escapeshellcmd('php ' . self::SETUP . ' ' . self::EVENTS) . ' 2>/dev/null');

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
        // Long enough for every process to boot its kernel before the instant they all reply at.
        $startAt = (string) (\microtime(true) + 15);
        $processes = Vec\map($replies, static fn (array $reply): array => self::start($startAt, ...$reply));

        $outcomes = Vec\map($processes, static function (array $process): string {
            [$handle, $pipes] = $process;
            $out = Str\trim((string) \stream_get_contents($pipes[1]));
            \fclose($pipes[1]);
            \proc_close($handle);

            return $out;
        });

        self::assertFalse(Iter\contains($outcomes, 'late'), 'a process missed the instant, so the replies were not parallel');

        return $outcomes;
    }

    /** @return array{0: resource, 1: array<int, resource>} */
    private static function start(string ...$arguments): array
    {
        $handle = \proc_open(['php', self::REPLY, ...$arguments], [1 => ['pipe', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
        self::assertIsResource($handle);

        return [$handle, $pipes];
    }

    private static function scheduled(string $type, string $event): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne('SELECT count(*) FROM scheduled_notifications WHERE type = ? AND event_id = ?', [$type, $event]));
    }

    /** The changes from the push's own start on, which are the ones it counts. */
    private static function repliesInThePush(string $event): int
    {
        $connection = self::em()->getConnection();
        $from = new DateTimeImmutable(Type\string()->coerce($connection->fetchOne("SELECT payload->>'from' FROM scheduled_notifications WHERE type = ? AND event_id = ?", [GuestRepliesPush::NAME, $event])));

        return Type\int()->coerce($connection->fetchOne('SELECT count(*) FROM guest_reply_changes WHERE event_id = ? AND created_at >= ?', [$event, $from->format('Y-m-d H:i:s')]));
    }
}
