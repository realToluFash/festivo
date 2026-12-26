<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Billing\UnpaidForAccountRemover;
use App\Domain\Messaging\Model\Audience;
use App\Domain\RunOfShow\Card\RunOfShowCard;
use App\Domain\RunOfShow\Card\RunOfShowCardEraser;
use App\Enum\NotificationPriority;
use App\Enum\Permission;
use App\Enum\ScheduledNotificationStatus;
use App\Tests\FunctionalTestCase;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use Override;
use PHPUnit\Framework\Attributes\Test;
use Psl\Async;
use Psl\DateTime\Duration;
use Psl\Json;
use Psl\Type;
use Symfony\Component\Clock\NativeClock;
use Symfony\Component\Uid\Uuid;

/** The staffing erasure and the worker's fan-out of a card of the same event, each on its own connection (sc-210734). */
final class RunOfShowCardErasureRaceTest extends FunctionalTestCase
{
    private const string SETUP = __DIR__ . '/../Fixtures/Concurrency/guest-reply-race-setup.php';

    private const string CONSOLE = __DIR__ . '/../../bin/console';

    /** @var ?array{userId: string, organisationId: string} */
    private ?array $made = null;

    #[Override]
    protected function tearDown(): void
    {
        if (null !== $this->made) {
            $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
            $ids = ['organisation' => $this->made['organisationId'], 'user' => $this->made['userId']];
            $this->clearNotifications($elsewhere, $this->made);
            $elsewhere->executeStatement('DELETE FROM audit_entries WHERE actor_id = :user OR subject_id IN (:user, :organisation) OR subject_id IN (SELECT id FROM events WHERE organisation_id = :organisation) OR subject_id IN (SELECT g.id FROM guests g JOIN events e ON e.id = g.event_id WHERE e.organisation_id = :organisation)', $ids);
            $elsewhere->executeStatement('DELETE FROM organisations WHERE id = :organisation', ['organisation' => $ids['organisation']]);
            $elsewhere->executeStatement('DELETE FROM users WHERE id = :user', ['user' => $ids['user']]);
            new UnpaidForAccountRemover($elsewhere)->remove();
            $elsewhere->close();
        }

        parent::tearDown();
    }

    #[Test]
    public function anErasureHoldingTheEventTakesTheCardWhileItsFanOutWaits(): void
    {
        $eventId = $this->eventWithACardDue();
        $erasure = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $erasure->beginTransaction();

        try {
            $erasure->executeStatement('SELECT 1 FROM events WHERE id = :id FOR UPDATE', ['id' => $eventId]);
            $worker = \proc_open(['php', self::CONSOLE, 'app:notifications:work', '--env=test', '--once', '--heartbeat=/dev/null'], [1 => ['file', '/dev/null', 'w'], 2 => ['file', '/dev/null', 'w']], $pipes);
            self::assertIsResource($worker);
            self::waitUntilOneWaits($erasure);

            // Shorter than Postgres's deadlock_timeout, so a worker holding the card always fails this side.
            $erasure->executeStatement("SET LOCAL lock_timeout = '500ms'");
            new RunOfShowCardEraser($erasure, new NativeClock())->wipe([$eventId]);
            $erasure->commit();
        } finally {
            $erasure->close();
        }

        self::assertSame(0, \proc_close($worker));
        self::assertSame(
            [['status' => ScheduledNotificationStatus::Cancelled->value, 'outcome' => RunOfShowCardEraser::OUTCOME, 'deliveries' => 0]],
            self::em()->getConnection()->fetchAllAssociative('SELECT s.status, s.outcome, (SELECT count(*) FROM notification_deliveries d WHERE d.scheduled_notification_id = s.id) AS deliveries FROM scheduled_notifications s WHERE s.event_id = :id', ['id' => $eventId]),
        );
    }

    /** Committed, and the only notification the worker finds of this organisation's. */
    private function eventWithACardDue(): string
    {
        $made = Type\shape([
            'userId' => Type\string(),
            'organisationId' => Type\string(),
            'events' => Type\non_empty_vec(Type\shape(['eventId' => Type\string()], true)),
        ])->coerce(Json\decode((string) \shell_exec(\escapeshellcmd('php ' . self::SETUP . ' 1') . ' 2>/dev/null')));
        $this->made = ['userId' => $made['userId'], 'organisationId' => $made['organisationId']];
        $elsewhere = DriverManager::getConnection(self::em()->getConnection()->getParams());
        $this->clearNotifications($elsewhere, $this->made);
        $eventId = $made['events'][0]['eventId'];

        $elsewhere->insert('scheduled_notifications', [
            'id' => Uuid::v7()->toRfc4122(),
            'type' => RunOfShowCard::NAME,
            'cancellation_key' => RunOfShowCard::key($eventId, '2030-06-12', null),
            'source_id' => 'schedule-press:' . Uuid::v7()->toRfc4122(),
            'event_id' => $eventId,
            'trigger' => '{}',
            'due_at' => '2026-01-01 00:00:00',
            'audience' => Json\encode(Audience::memberOfEvent(Uuid::fromString($made['organisationId']), Uuid::fromString($eventId), Permission::RunOfShowManage, Uuid::fromString($made['userId']))->toArray()),
            'payload' => Json\encode(['eventId' => $eventId, 'day' => '2030-06-12', 'place' => null]),
            'priority' => NotificationPriority::Urgent->value,
            'status' => ScheduledNotificationStatus::Pending->value,
            'created_at' => '2026-01-01 00:00:00',
        ]);

        $elsewhere->close();

        return $eventId;
    }

    /** @param array{userId: string, organisationId: string} $made */
    private function clearNotifications(Connection $connection, array $made): void
    {
        $connection->executeStatement(
            "DELETE FROM scheduled_notifications WHERE organisation_id = :organisation OR event_id IN (SELECT id FROM events WHERE organisation_id = :organisation) OR audience -> 'conditions' ->> 'address' IN (SELECT address FROM email_addresses WHERE user_id = :user)",
            ['organisation' => $made['organisationId'], 'user' => $made['userId']],
        );
    }

    private static function waitUntilOneWaits(Connection $holder): void
    {
        $giveUpAt = \microtime(true) + 40;

        do {
            Async\sleep(Duration::milliseconds(100));
            // A transaction keeps its first look at pg_stat_activity until told to look again.
            $holder->executeStatement('SELECT pg_stat_clear_snapshot()');
            $waiting = Type\int()->coerce($holder->fetchOne("SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"));
        } while (0 === $waiting && \microtime(true) < $giveUpAt);

        self::assertSame(1, $waiting, 'the fan-out is waiting on the event');
    }
}
