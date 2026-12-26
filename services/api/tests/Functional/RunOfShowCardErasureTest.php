<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Domain\RunOfShow\Card\RunOfShowCard;
use App\Domain\RunOfShow\Card\RunOfShowCardEraser;
use App\Domain\Staff\Erasure\StaffingEraser;
use App\Entity\GuestDataRetention;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingPushSender;
use App\Tests\Traits\RunsGuestDataRetention;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use RuntimeException;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Tester\CommandTester;

final class RunOfShowCardErasureTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use RunsGuestDataRetention;

    private const string NOW = '2026-10-17T13:20:00+00:00';

    private const string RUN_AT = '2026-10-24T13:20:00+00:00';

    private const string NEXT_RUN_AT = '2026-10-31T13:20:00+00:00';

    private const string ENDED = '2025-10-24T13:20:00+00:00';

    private const string LATER = '2026-09-01T10:00:00+00:00';

    private string $eventId;

    private User $colleague;

    private int $presses = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->owner = $this->account('ada@lumen.pt', 'Europe/Lisbon');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Lumen', 'PT', 'Europe/Lisbon');
        self::em()->flush();
        $this->colleague = $this->member('bisi@lumen.pt', SeededRole::Admin, 'Europe/Lisbon');
        $this->eventId = $this->ended("Adunni & Femi's wedding", self::ENDED);
        self::em()->persist(new GuestDataRetention(self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone'), true));
        self::em()->flush();
        $this->onlyCardsToSend();
    }

    #[Test]
    public function theRunTakesEverybodyWhoPressedOffEveryTracksCardAndKeepsWhatHappened(): void
    {
        $this->pressedOnTwoTracks($this->eventId);
        $elsewhere = $this->ended('A later wedding', self::LATER);
        $this->pressedOnTwoTracks($elsewhere);
        $people = [$this->id($this->owner), $this->id($this->colleague)];
        self::assertEqualsCanonicalizing($people, $this->linked($this->eventId));
        self::assertSame(0, $this->rows('staff_members WHERE event_id = :id', $this->eventId), 'neither was ever on the roster');
        $presses = $this->pressed($this->eventId);
        $items = $this->items($this->eventId);
        $cards = $this->cards($this->eventId);
        $untouched = $this->stored($elsewhere);
        $notices = $this->rows("scheduled_notifications WHERE type <> 'run_of_show.card' AND :id <> ''", $this->eventId);

        $this->runAt(self::NOW);
        $this->runAt(self::RUN_AT);

        self::assertSame([], $this->linked($this->eventId));
        self::assertSame($presses, $this->pressed($this->eventId));
        self::assertSame($items, $this->items($this->eventId));
        self::assertSame($cards, $this->cards($this->eventId), 'each card keeps its outcome');
        self::assertSame($untouched, $this->stored($elsewhere));
        self::assertGreaterThanOrEqual($notices, $this->rows("scheduled_notifications WHERE type <> 'run_of_show.card' AND :id <> ''", $this->eventId));
        self::assertNotNull(self::em()->find(User::class, $this->colleague->getId()));
    }

    #[Test]
    public function aCardsLinkAloneListsItsEventForStaffingAndIsClearedAYearAfterItEnded(): void
    {
        $this->onlyCardsLeft($this->eventId);
        $younger = $this->ended('A day short', '2025-10-24T13:20:01+00:00');
        $this->onlyCardsLeft($younger);
        $empty = $this->ended('Nobody pressed', self::ENDED);
        $this->sql('DELETE FROM guests WHERE event_id = :id', $empty);

        $this->runAt(self::NOW);

        self::assertSame([[$this->eventId, false, true]], $this->listed());

        $this->runAt(self::RUN_AT);

        self::assertSame([], $this->linked($this->eventId));
        self::assertNotSame([], $this->linked($younger));
        self::assertSame(
            [true, false, false],
            Vec\map([$this->eventId, $younger, $empty], fn (string $id): bool => 1 === $this->rows('events WHERE id = :id AND staffing_erased_at IS NOT NULL', $id)),
        );
    }

    #[Test]
    public function aNoticeOfGuestsAloneLeavesTheLinkForTheFirstRunWhoseNoticeCoversStaffing(): void
    {
        $this->pressedOnTwoTracks($this->eventId);
        $this->sql('UPDATE schedule_presses SET pressed_by_id = NULL, pressed_by_name = NULL WHERE event_id = :id', $this->eventId);
        $this->runAt(self::NOW);
        self::service(Connection::class)->executeStatement("UPDATE guest_data_retentions SET run_staffing_event_ids = '[]'");
        self::em()->clear();

        $this->runAt(self::RUN_AT);
        self::assertSame(0, $this->rows('guests WHERE event_id = :id AND erased_at IS NULL', $this->eventId));
        self::assertNotSame([], $this->linked($this->eventId));
        self::assertSame([[$this->eventId, false, true]], $this->listed());

        $this->runAt(self::NEXT_RUN_AT);
        self::assertSame([], $this->linked($this->eventId));
    }

    #[Test]
    public function anEnterpriseContractKeepsTheLink(): void
    {
        $this->onlyCardsLeft($this->eventId);
        $this->runAt(self::NOW);
        $this->moveTo(Plan::Enterprise);

        $this->runAt(self::RUN_AT);

        self::assertNotSame([], $this->linked($this->eventId));
    }

    #[Test]
    public function cardsLeftByAnEarlierErasureAreCleanedAndACleanupCutShortIsFinishedByTheNext(): void
    {
        $second = $this->ended('Erased as well', self::ENDED);
        $kept = $this->ended('Never erased', self::LATER);

        foreach ([$this->eventId, $second, $kept] as $id) {
            $this->onlyCardsLeft($id);
        }

        foreach ([$this->eventId, $second] as $id) {
            $this->sql("UPDATE events SET staffing_erased_at = '2026-10-10 13:20:00' WHERE id = :id", $id);
        }

        self::service(RunOfShowCardEraser::class)->wipe([$this->eventId]);
        self::assertNotSame([], $this->linked($second));

        self::assertStringContainsString('1 events', $this->cleanUp());
        self::assertSame([[], []], [$this->linked($this->eventId), $this->linked($second)]);
        self::assertNotSame([], $this->linked($kept));
        self::assertSame(2, $this->rows("events WHERE staffing_erased_at = '2026-10-10 13:20:00' AND :id <> ''", $second), 'the original erasure stands');

        $once = [$this->stored($this->eventId), $this->stored($second), $this->stored($kept)];
        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::assertStringContainsString('0 events', $this->cleanUp());
        self::assertSame($once, [$this->stored($this->eventId), $this->stored($second), $this->stored($kept)]);
    }

    #[Test]
    public function aCardStillQueuedIsCancelledAndNeverSentToAnybody(): void
    {
        $this->press($this->owner, $this->item($this->eventId, 'Speeches', 'Ballroom'), 'start');
        $this->erase();

        self::drainNotifications();

        self::assertSame([], $this->sentCards());
        self::assertSame([], $this->linked($this->eventId));
        self::assertSame([['cancelled', RunOfShowCardEraser::OUTCOME]], $this->cards($this->eventId));
    }

    #[Test]
    public function aCardAlreadyFannedOutIsNotSentOnceErased(): void
    {
        $this->press($this->owner, $this->item($this->eventId, 'Speeches', 'Ballroom'), 'start');
        $this->sendingRefused(static fn (): RuntimeException => new RuntimeException('Try again.'));
        self::drainNotifications();
        self::assertSame(1, $this->rows("notification_deliveries WHERE event_id = :id AND type = 'run_of_show.card' AND status = 'pending'", $this->eventId));

        $this->erase();
        $this->sendingRefused(null);
        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::drainNotifications();

        self::assertSame([], $this->sentCards());
        self::assertSame([], $this->linked($this->eventId));
    }

    /** What stops a delivery the worker had already read when the erasure committed. */
    #[Test]
    public function aCardIsStillDueOnlyUntilItsEventIsErased(): void
    {
        $card = self::service(RunOfShowCard::class);
        $payload = ['eventId' => $this->eventId, 'day' => '2030-11-14', 'place' => 'Ballroom'];
        self::assertTrue($card->isStillDue($payload));

        $this->erase();

        self::assertFalse($card->isStillDue($payload));
    }

    #[Test]
    public function aSendInProgressAsItIsErasedPutsNoLinkBackWhetherItGoesOrFails(): void
    {
        $item = $this->item($this->eventId, 'Speeches', 'Ballroom');
        $second = $this->ended('Erased as well', self::ENDED);
        $this->onlyCardsToSend();
        $this->press($this->owner, $item, 'start');
        $this->sendingRefused(function (): ?RuntimeException {
            $this->erase();

            return null;
        });
        self::drainNotifications();
        self::assertCount(1, $this->sentCards());
        self::assertSame([], $this->linked($this->eventId));

        $this->eventId = $second;
        $this->press($this->owner, $this->item($second, 'Speeches', 'Ballroom'), 'start');
        $this->sendingRefused(function (): RuntimeException {
            $this->erase();

            return new RuntimeException('Try again.');
        });
        self::drainNotifications();
        self::assertSame([], $this->linked($second));
    }

    #[Test]
    public function aPressAfterTheErasureStillWorksAndStoresNoCard(): void
    {
        $item = $this->item($this->eventId, 'Speeches', 'Ballroom');
        $this->press($this->owner, $item, 'start');
        self::drainNotifications();
        $this->erase();
        $cards = $this->stored($this->eventId);

        $this->press($this->colleague, $item, 'done');
        self::drainNotifications();

        self::assertSame($cards, $this->stored($this->eventId));
        self::assertSame([], $this->linked($this->eventId));
        self::assertSame(['start', 'done'], Vec\map($this->pressed($this->eventId), static fn (array $press): mixed => $press['kind']));
        self::assertSame([[true, true]], Vec\map($this->items($this->eventId), static fn (array $row): array => [null !== $row['started_at'], null !== $row['ended_at']]));
    }

    #[Test]
    public function aBackupFromBeforeTheErasureLosesTheLinksAgainWhenItIsRestored(): void
    {
        $this->pressedOnTwoTracks($this->eventId);
        $stored = $this->stored($this->eventId);
        $this->runAt(self::NOW);
        $this->runAt(self::RUN_AT);
        $this->sql('UPDATE events SET staffing_erased_at = NULL WHERE id = :id', $this->eventId);

        foreach ($stored as $row) {
            $this->sql("UPDATE scheduled_notifications SET audience = CAST('" . $row['audience'] . "' AS jsonb) WHERE id = :id", Type\string()->coerce($row['id']));
        }

        self::assertNotSame([], $this->linked($this->eventId));
        self::service(StaffingEraser::class)->replayKept();

        self::assertSame([], $this->linked($this->eventId));
    }

    /** What making an event live tells its people goes first. */
    private function onlyCardsToSend(): void
    {
        self::drainNotifications();
        self::service(RecordingPushSender::class)->sent = [];
    }

    private function erase(): void
    {
        $event = $this->eventId;
        $this->sql("UPDATE events SET staffing_erased_at = '2026-10-17 13:20:00' WHERE id = :id", $event);
        $this->sql('UPDATE schedule_presses SET pressed_by_id = NULL, pressed_by_name = NULL WHERE event_id = :id', $event);
        self::service(RunOfShowCardEraser::class)->wipe([$event]);
        self::em()->clear();
    }

    private function cleanUp(): string
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::fail('no kernel'))->find('app:erase-run-of-show-card-links'));
        self::assertSame(0, $tester->execute([]));

        return $tester->getDisplay();
    }

    private function runAt(string $instant): void
    {
        self::mockTime(new DateTimeImmutable($instant));
        self::service(GuestDataRetentions::class)->runDue();
        self::em()->clear();
    }

    /** @return list<array{string, bool, bool}> each event the next run names, and whether for its guests and its staffing */
    private function listed(): array
    {
        $events = Type\shape(['events' => Type\vec(Type\shape(['id' => Type\string(), 'guests' => Type\bool(), 'staffing' => Type\bool()], true))], true)->coerce($this->as($this->owner, 'GET', $this->path())['nextRun'])['events'];

        return Vec\map($events, static fn (array $event): array => [$event['id'], $event['guests'], $event['staffing']]);
    }

    /** Two people on the Ballroom's card and one on the Foyer's, each sent. */
    private function pressedOnTwoTracks(string $event): void
    {
        $speeches = $this->item($event, 'Speeches', 'Ballroom');
        $carriages = $this->item($event, 'Carriages', 'Foyer');
        $current = $this->eventId;
        $this->eventId = $event;

        foreach ([[$this->owner, $speeches, 'start'], [$this->colleague, $speeches, 'done'], [$this->owner, $carriages, 'start']] as [$who, $item, $kind]) {
            $this->press($who, $item, $kind);
            self::drainNotifications();
        }

        $this->eventId = $current;
    }

    /** What is left once the presses lost who made them and no guest is on the list. */
    private function onlyCardsLeft(string $event): void
    {
        $this->pressedOnTwoTracks($event);
        $this->sql('UPDATE schedule_presses SET pressed_by_id = NULL, pressed_by_name = NULL WHERE event_id = :id', $event);
        $this->sql('DELETE FROM guests WHERE event_id = :id', $event);
    }

    private function item(string $event, string $title, string $place): string
    {
        $answer = $this->as($this->owner, 'POST', '/api/events/' . $event . '/schedule/items', ['title' => $title, 'startsAt' => '2030-11-14T20:00', 'lengthMinutes' => 10, 'place' => $place]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\string()->coerce($answer['itemId'] ?? null);
    }

    private function press(User $who, string $item, string $kind): void
    {
        $this->client->setServerParameter('HTTP_IDEMPOTENCY_KEY', 'press-of-the-night-' . ++$this->presses);
        $answer = $this->as($who, 'POST', '/api/events/' . $this->eventId . '/schedule/items/' . $item . '/presses', ['kind' => $kind]);
        self::assertSame(200, $this->statusCode(), Json\encode($answer));
    }

    /** @param ?callable(): ?RuntimeException $refusing */
    private function sendingRefused(?callable $refusing): void
    {
        self::service(RecordingPushSender::class)->refusing = null === $refusing ? null : $refusing(...);
    }

    /** @return list<string> who each card went to */
    private function sentCards(): array
    {
        return Vec\map(Vec\filter(self::service(RecordingPushSender::class)->sent, static fn (array $push): bool => $push['notification']->silent), static fn (array $push): string => $push['recipient']->id->toRfc4122());
    }

    /** @return list<string> every account a stored card or delivery of the event's names */
    private function linked(string $event): array
    {
        $stored = Json\encode($this->stored($event));

        return Vec\filter([$this->id($this->owner), $this->id($this->colleague)], static fn (string $id): bool => Str\contains($stored, $id));
    }

    /** @return list<array<string, mixed>> every column of each card, with its deliveries */
    private function stored(string $event): array
    {
        return self::service(Connection::class)->fetchAllAssociative(
            'SELECT s.*, (SELECT json_agg(d ORDER BY d.id) FROM notification_deliveries d WHERE d.scheduled_notification_id = s.id) AS deliveries FROM scheduled_notifications s WHERE s.event_id = :id AND s.type = :type ORDER BY s.id',
            ['id' => $event, 'type' => RunOfShowCard::NAME],
        );
    }

    /** @return list<array{mixed, mixed}> each card's status and outcome */
    private function cards(string $event): array
    {
        return Vec\map($this->stored($event), static fn (array $row): array => [$row['status'], $row['outcome']]);
    }

    /** @return list<array<string, mixed>> */
    private function pressed(string $event): array
    {
        return self::service(Connection::class)->fetchAllAssociative('SELECT id, item_id, kind, pressed_at FROM schedule_presses WHERE event_id = :id ORDER BY id', ['id' => $event]);
    }

    /** @return list<array<string, mixed>> */
    private function items(string $event): array
    {
        return self::service(Connection::class)->fetchAllAssociative('SELECT id, started_at, ended_at, skipped FROM schedule_items WHERE event_id = :id ORDER BY id', ['id' => $event]);
    }

    private function rows(string $from, string $event): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM ' . $from, ['id' => $event]));
    }

    private function sql(string $statement, string $id): void
    {
        self::service(Connection::class)->executeStatement($statement, ['id' => $id]);
        self::em()->clear();
    }

    private function id(User $user): string
    {
        return $user->getId()->toRfc4122();
    }
}
