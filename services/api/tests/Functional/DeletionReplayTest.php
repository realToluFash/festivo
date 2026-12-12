<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Deletion\DeletionRecorder;
use App\Deletion\DeletionRecords;
use App\Deletion\DeletionReplay;
use App\Deletion\KeptEntries;
use App\Deletion\Pruner;
use App\Deletion\Restorer;
use App\Domain\Guest\Removal\GuestRemovals;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Plan\PlanChanger;
use App\Domain\User\UserRegistrar;
use App\Entity\AuditEntry;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\KitchenCopy;
use App\Entity\MealAnswer;
use App\Entity\MenuCourse;
use App\Entity\Organisation;
use App\Entity\SeatAssignment;
use App\Entity\SeatingTable;
use App\Entity\User;
use App\Enum\DeletedKind;
use App\Enum\MealAnswerKind;
use App\Enum\Plan;
use App\Enum\RecordedDeletionKind;
use App\Http\AfterResponse;
use App\Storage\ObjectStore;
use App\Tests\ApiTestCase;
use App\Tests\Traits\OnboardsAccounts;
use AsyncAws\S3\S3Client;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use Psr\Log\NullLogger;
use RuntimeException;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** Each test deletes through the product, then puts the row back as a restore of the night before would, and replays (sc-156088). */
final class DeletionReplayTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string AT = '2027-01-17 13:20:00';

    private const string ORGANISATION = 'Ìrè Events';

    private User $owner;

    private Organisation $organisation;

    private string $event;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::AT));
        $this->owner = self::service(UserRegistrar::class)->register('folake@ire.events', 'Folake', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, self::ORGANISATION, 'NG', 'Africa/Lagos');
        self::em()->flush();
        self::service(PlanChanger::class)->change($this->organisation, Plan::Enterprise, 'Ada at Soirely', 'A test needs it.');
        self::em()->flush();
        $this->event = $this->idIn($this->send('POST', $this->path('/events'), ['name' => 'Wedding', 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']), 'event');
    }

    #[Test]
    public function anEventIsDeletedAgainAtItsOriginalTimeAndRestorableUntilItsOriginalDeadline(): void
    {
        $this->send('DELETE', '/api/events/' . $this->event, ['name' => 'Wedding']);
        $this->bringBack('events', $this->event);

        self::mockTime(new DateTimeImmutable('2027-02-16 13:19:59'));
        $this->replay();

        self::assertSame([self::AT, $this->owner->getId()->toRfc4122()], $this->deletion('events', $this->event));
        $this->send('GET', '/api/events/' . $this->event);
        self::assertResponseStatusCodeSame(404);
        self::assertSame(0, $this->replayed($this->event), 'a second replay finds nothing to change');

        self::service(Restorer::class)->restore(DeletedKind::Event, Uuid::fromString($this->event), 'Support');
        self::assertSame([null, null], $this->deletion('events', $this->event));
    }

    #[Test]
    public function anOrganisationIsDeletedAgainAndNoLongerRestorableOnceItsOriginalWindowCloses(): void
    {
        $id = $this->organisation->getId()->toRfc4122();
        $this->send('DELETE', $this->path(''), ['name' => self::ORGANISATION]);
        $this->bringBack('organisations', $id);

        self::mockTime(new DateTimeImmutable('2027-02-16 13:20:00'));
        $this->replay();
        self::assertSame(self::AT, $this->deletion('organisations', $id)[0]);

        try {
            self::service(Restorer::class)->restore(DeletedKind::Organisation, $this->organisation->getId(), 'Support');
            self::fail('restored after its window');
        } catch (RuntimeException $refused) {
            self::assertStringContainsString('window closed', $refused->getMessage());
        }

        self::service(Pruner::class)->prune();
        self::assertSame(0, $this->rows('organisations', $id));
        self::assertSame(0, $this->rows('events', $this->event));
    }

    #[Test]
    public function theDeletionIsInTheAuditTrailAgainUnderWhoeverMadeIt(): void
    {
        $this->send('DELETE', '/api/events/' . $this->event, ['name' => 'Wedding']);
        $this->bringBack('events', $this->event);
        $this->db()->executeStatement("DELETE FROM audit_entries WHERE action = 'event.deleted'");
        self::mockTime(new DateTimeImmutable('2027-01-20 09:00:00'));

        $this->replay();

        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => 'event.deleted', 'subjectId' => Uuid::fromString($this->event)]) ?? self::fail('no entry');
        self::assertSame(['Folake', self::AT], [$entry->getActorLabel(), $entry->getOccurredAt()->format('Y-m-d H:i:s')]);
    }

    #[Test]
    public function anEventSupportRestoredStaysRestoredWhenTheBackupHoldsItDeleted(): void
    {
        $this->send('DELETE', '/api/events/' . $this->event, ['name' => 'Wedding']);
        self::mockTime(new DateTimeImmutable('2027-02-15 09:00:00'));
        self::service(Restorer::class)->restore(DeletedKind::Event, Uuid::fromString($this->event), 'Support');
        self::service(DeletionRecorder::class)->sendAll();
        $this->db()->executeStatement('UPDATE events SET deleted_at = :at WHERE id = :id', ['at' => self::AT, 'id' => $this->event]);

        self::mockTime(new DateTimeImmutable('2027-02-18 09:00:00'));
        $this->replay();
        self::service(Pruner::class)->prune();

        self::assertSame([null, null], $this->deletion('events', $this->event));
    }

    #[Test]
    public function anEventDeletedAndRestoredSinceTheBackupIsLeftAlone(): void
    {
        $this->send('DELETE', '/api/events/' . $this->event, ['name' => 'Wedding']);
        self::service(Restorer::class)->restore(DeletedKind::Event, Uuid::fromString($this->event), 'Support');
        self::service(DeletionRecorder::class)->sendAll();

        $this->replay();

        self::assertSame([null, null], $this->deletion('events', $this->event));
    }

    #[Test]
    public function aGuestComesOffTheListAgainWithTheirCompanionsAndIsErasedWhenTheyWouldHaveBeen(): void
    {
        $guest = $this->guest('Adaeze', ['Obi']);
        $this->send('DELETE', $this->guests('/' . $guest));
        $this->db()->executeStatement('UPDATE guests SET removed_at = NULL, removed_by_id = NULL WHERE event_id = :id', ['id' => $this->event]);

        self::mockTime(new DateTimeImmutable('2027-01-17 13:34:59'));
        $this->replay();

        self::assertSame(2, $this->removed(self::AT));
        self::service(GuestRemovals::class)->eraseLapsed();
        self::assertSame(1, $this->rows('guests', $guest));

        self::mockTime(new DateTimeImmutable('2027-01-17 13:35:00'));
        self::service(GuestRemovals::class)->eraseLapsed();
        self::assertSame(0, $this->rows('guests', $guest));
    }

    #[Test]
    public function guestsRemovedTogetherComeOffTogetherAgain(): void
    {
        $guests = [$this->guest('Adaeze'), $this->guest('Bisi')];
        $this->send('POST', $this->guests('/removals'), ['guestIds' => $guests]);
        self::assertResponseIsSuccessful();
        $removal = $this->db()->fetchOne('SELECT removal_id FROM guests WHERE id = :id', ['id' => $guests[0]]);
        self::assertNotNull($removal);
        $this->db()->executeStatement('UPDATE guests SET removed_at = NULL, removed_by_id = NULL, removal_id = NULL WHERE event_id = :id', ['id' => $this->event]);

        $this->replay();

        self::assertSame(2, Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM guests WHERE removal_id = :id AND removed_by_id = :by', ['id' => $removal, 'by' => $this->owner->getId()->toRfc4122()])));
    }

    #[Test]
    public function aGuestPutBackWithUndoStaysOnTheListWhenTheBackupHoldsThemRemoved(): void
    {
        $guest = $this->guest('Adaeze', ['Obi']);
        $this->send('DELETE', $this->guests('/' . $guest));
        self::service(GuestRemovals::class)->undo(self::em()->find(Event::class, $this->event) ?? self::fail('no event'), $guest);
        self::service(DeletionRecorder::class)->sendAll();
        $this->db()->executeStatement('UPDATE guests SET removed_at = :at WHERE event_id = :id', ['at' => self::AT, 'id' => $this->event]);

        $this->replay();

        self::assertSame(2, Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM guests WHERE event_id = :id AND removed_at IS NULL', ['id' => $this->event])));
    }

    #[Test]
    public function guestsRemovedTogetherAndPutBackStayOnTheListWhenTheBackupHoldsThemRemoved(): void
    {
        $this->send('POST', $this->guests('/removals'), ['guestIds' => [$this->guest('Adaeze'), $this->guest('Bisi')]]);
        self::assertResponseIsSuccessful();
        $removal = Type\string()->coerce($this->db()->fetchOne('SELECT DISTINCT removal_id FROM guests WHERE event_id = :id', ['id' => $this->event]));
        $this->send('DELETE', $this->guests('/removals/' . $removal));
        self::assertResponseIsSuccessful();
        $this->db()->executeStatement('UPDATE guests SET removed_at = :at, removal_id = :removal WHERE event_id = :id', ['at' => self::AT, 'removal' => $removal, 'id' => $this->event]);

        $this->replay();

        self::assertSame(2, Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM guests WHERE event_id = :id AND removed_at IS NULL', ['id' => $this->event])));
    }

    #[Test]
    public function aGuestOfAnEventDeletedLaterIsReplayedToo(): void
    {
        $guest = $this->guest('Adaeze');
        $this->send('DELETE', $this->guests('/' . $guest));
        $this->send('DELETE', '/api/events/' . $this->event, ['name' => 'Wedding']);
        $this->db()->executeStatement('UPDATE guests SET removed_at = NULL WHERE id = :id', ['id' => $guest]);
        $this->bringBack('events', $this->event);

        $this->replay();

        self::assertSame(1, $this->removed(self::AT));
        self::assertSame(self::AT, $this->deletion('events', $this->event)[0]);
    }

    #[Test]
    public function aCompanionRemovedByEditingTheirGuestIsGoneAgainWithTheirSeatAndMealAndNobodyElseIs(): void
    {
        $guest = $this->guest('Adaeze', ['Obi', 'Nneka']);
        [$obi, $nneka] = $this->companionsOf($guest);
        $this->seatAndFeed([$guest, $obi, $nneka]);
        $this->db()->executeStatement('UPDATE guests SET arrived_at = :at, arrived_by_id = :by WHERE id = :id', ['at' => self::AT, 'by' => $this->owner->getId()->toRfc4122(), 'id' => $obi]);
        $backup = $this->backUp($obi);
        $this->db()->executeStatement('UPDATE guests SET arrived_at = NULL, arrived_by_id = NULL WHERE id = :id', ['id' => $obi]);

        $this->edit($guest, [['id' => $nneka, 'fullName' => 'Nneka']]);
        self::assertSame(0, $this->rows('guests', $obi));
        $this->bringPersonBack($backup);
        self::assertSame([3, 3, 3], $this->peopleSeatsAndMeals());
        $this->db()->executeStatement("DELETE FROM audit_entries WHERE action = 'guest.updated'");
        self::mockTime(new DateTimeImmutable('2027-01-20 09:00:00'));

        $this->replay();

        self::assertSame([$nneka], $this->companionsOf($guest));
        self::assertSame([2, 2, 2], $this->peopleSeatsAndMeals());
        self::assertSame(['people' => 2, 'guests' => 1, 'companions' => 1], $this->send('GET', $this->guests(''))['counts'] ?? null);
        $entry = self::em()->getRepository(AuditEntry::class)->findOneBy(['action' => 'guest.updated', 'subjectId' => Uuid::fromString($guest)]) ?? self::fail('no entry');
        self::assertSame(['Folake', self::AT, ['companions' => [null, null]]], [$entry->getActorLabel(), $entry->getOccurredAt()->format('Y-m-d H:i:s'), $entry->getChanges()]);
        self::assertSame(0, $this->replayed($guest), 'a second replay finds nobody to delete');
    }

    #[Test]
    public function aCompanionGoneAgainLeavesTheRestoredKitchenCopiesToo(): void
    {
        $guest = $this->guest('Adaeze', ['Obi', 'Nneka']);
        [$obi, $nneka] = $this->companionsOf($guest);
        $person = static fn (string $id, string $name): array => ['id' => $id, 'name' => $name, 'allergens' => ['sesame']];
        $line = static fn (?string $id, ?string $name): array => ['kind' => 'allergyNew', 'code' => 'sesame', 'guest' => $id, 'who' => $name, 'count' => 1];
        $given = ['coming' => 3, 'allergic' => [$person($guest, 'Adaeze'), $person($obi, 'Obi'), $person($nneka, 'Nneka')], 'changes' => ['since' => self::AT, 'lines' => [$line($obi, 'Obi'), $line($nneka, 'Nneka')]]];
        $copy = new KitchenCopy(self::em()->find(Event::class, $this->event) ?? self::fail('no event'), new DateTimeImmutable(self::AT), self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user'), true, $given);
        self::em()->persist($copy);
        self::em()->flush();
        $backup = $this->backUp($obi);
        $left = [...$given, 'allergic' => [$person($guest, 'Adaeze'), $person($nneka, 'Nneka')], 'changes' => ['since' => self::AT, 'lines' => [$line(null, null), $line($nneka, 'Nneka')]]];

        $this->edit($guest, [['id' => $nneka, 'fullName' => 'Nneka']]);
        self::assertEquals($left, $this->sheetOf($copy));
        $this->bringPersonBack($backup);
        $this->db()->executeStatement('UPDATE kitchen_copies SET sheet = :sheet WHERE id = :id', ['sheet' => Json\encode($given), 'id' => $copy->getId()->toRfc4122()]);

        $this->replay();

        self::assertSame(0, $this->rows('guests', $obi));
        self::assertEquals($left, $this->sheetOf($copy));
    }

    #[Test]
    public function aCompanionRemovedBeforeTheirGuestWasTakenOffTheListIsStillGoneAgain(): void
    {
        $guest = $this->guest('Adaeze', ['Obi', 'Nneka']);
        [$obi, $nneka] = $this->companionsOf($guest);
        $backup = $this->backUp($obi);
        $this->edit($guest, [['id' => $nneka, 'fullName' => 'Nneka']]);
        $this->send('DELETE', $this->guests('/' . $guest));
        self::assertResponseIsSuccessful();
        $this->bringPersonBack($backup);
        $this->db()->executeStatement('UPDATE guests SET removed_at = NULL, removed_by_id = NULL WHERE event_id = :id', ['id' => $this->event]);

        $this->replay();

        self::assertSame(0, $this->rows('guests', $obi));
        self::assertSame(2, $this->removed(self::AT));
    }

    #[Test]
    public function anEditRecordsTheIdsOfTheCompanionsItRemovedAndNothingWhenItRemovedNone(): void
    {
        $guest = $this->guest('Adaeze', ['Obi', 'Nneka']);
        $companions = $this->companionsOf($guest);
        $this->edit($guest, [['id' => $companions[0], 'fullName' => 'Obinna'], ['id' => $companions[1], 'fullName' => 'Nneka']]);
        self::assertSame([], $this->companionEntries($companions));

        $this->edit($guest, []);

        self::assertSame([[
            'kind' => 'companion',
            'ids' => $companions,
            'at' => '2027-01-17T13:20:00Z',
            'putBack' => false,
            'by' => $this->owner->getId()->toRfc4122(),
            'removal' => null,
        ]], $this->companionEntries($companions));
    }

    #[Test]
    public function anEnquiryIsGoneAgain(): void
    {
        $created = $this->send('POST', $this->path('/enquiries'), ['clientName' => 'Ada', 'phoneNumber' => '0803 123 4567', 'phoneCountryCode' => 'NG']);
        self::assertResponseStatusCodeSame(201, Json\encode($created));
        $enquiry = Type\string()->coerce($created['id'] ?? null);
        $this->db()->executeStatement(Str\format("CREATE TEMPORARY TABLE backup ON COMMIT DROP AS SELECT * FROM enquiries WHERE id = '%s'", $enquiry));
        $this->send('DELETE', $this->path('/enquiries/' . $enquiry));
        self::assertSame(0, $this->rows('enquiries', $enquiry));
        $this->db()->executeStatement('INSERT INTO enquiries SELECT * FROM backup');

        $this->replay();

        self::assertSame(0, $this->rows('enquiries', $enquiry));
    }

    #[Test]
    public function anEntryForWhatTheBackupDoesNotHoldIsSkipped(): void
    {
        foreach (RecordedDeletionKind::cases() as $kind) {
            self::service(DeletionRecorder::class)->deleted($kind, [Uuid::v7()], new DateTimeImmutable(self::AT), Uuid::v7());
        }
        self::em()->flush();

        $this->replay();

        self::assertSame([null, null], $this->deletion('events', $this->event));
    }

    #[Test]
    public function anEntryHoldsIdsAndTimesOnlyAndWaitsNowhereOnceKept(): void
    {
        $store = self::service(ObjectStore::class);
        $this->send('DELETE', '/api/events/' . $this->event, ['name' => 'Wedding']);

        self::assertSame(0, Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM unsent_deletions')));
        $entries = Vec\filter(
            Vec\map($store->keptUnder(DeletionRecords::PREFIX), static fn (string $key): mixed => Json\decode($store->readKept($key))),
            fn (mixed $entry): bool => \is_array($entry) && [$this->event] === $entry['ids'],
        );
        self::assertSame([[
            'kind' => 'event',
            'ids' => [$this->event],
            'at' => '2027-01-17T13:20:00Z',
            'putBack' => false,
            'by' => $this->owner->getId()->toRfc4122(),
            'removal' => null,
        ]], $entries);
    }

    #[Test]
    public function aDeletionTheStoreRefusesStillSucceedsAndItsEntryWaitsUntilItIsTaken(): void
    {
        $store = self::service(ObjectStore::class);
        $nowhere = new ObjectStore(self::service(S3Client::class), 'no-such-bucket', 'no-such-bucket', '');
        $refusing = new DeletionRecords($nowhere, self::service(ClockInterface::class), new KeptEntries($nowhere, new NullLogger()));
        self::getContainer()->set(DeletionRecords::class, $refusing);

        $this->send('DELETE', '/api/events/' . $this->event, ['name' => 'Wedding']);

        self::assertResponseIsSuccessful();
        self::assertSame(self::AT, $this->deletion('events', $this->event)[0]);
        self::assertSame(0, self::service(DeletionRecorder::class)->sendUnsent());
        $waiting = $this->db()->fetchFirstColumn('SELECT id FROM unsent_deletions');
        self::assertCount(1, $waiting);

        $records = new DeletionRecords($store, self::service(ClockInterface::class), new KeptEntries($store, new NullLogger()));
        $recorder = new DeletionRecorder(self::em(), $this->db(), static fn (): DeletionRecords => $records, self::service(AfterResponse::class), new NullLogger());

        self::assertSame(1, $recorder->sendAll());
        self::assertSame([], $this->db()->fetchFirstColumn('SELECT id FROM unsent_deletions'));
        self::assertContains(DeletionRecords::PREFIX . Type\string()->coerce($waiting[0]) . '.json', $store->keptUnder(DeletionRecords::PREFIX));
    }

    /** At a time long before any other test's, so discarding what has expired takes only this one's from the bucket they share. */
    #[Test]
    public function anEntryIsDiscardedAfterFortyDays(): void
    {
        $recorder = self::service(DeletionRecorder::class);
        $recorder->deleted(RecordedDeletionKind::Guest, [Uuid::v7()], new DateTimeImmutable('2020-01-01 12:00:00'), null);
        self::em()->flush();
        $recorder->sendAll();

        self::mockTime(new DateTimeImmutable('2020-02-10 12:00:00'));
        self::assertSame(0, self::service(DeletionRecords::class)->discardExpired());
        self::mockTime(new DateTimeImmutable('2020-02-10 12:00:01'));
        self::assertSame(1, self::service(DeletionRecords::class)->discardExpired());
    }

    private function replay(): void
    {
        self::em()->clear();
        self::service(DeletionReplay::class)->run();
    }

    /** How many audit entries another replay adds for it. */
    private function replayed(string $id): int
    {
        $count = fn (): int => Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM audit_entries WHERE subject_id = :id', ['id' => $id]));
        $before = $count();
        $this->replay();

        return $count() - $before;
    }

    private function bringBack(string $table, string $id): void
    {
        self::assertResponseIsSuccessful();
        $this->db()->executeStatement(Str\format('UPDATE %s SET deleted_at = NULL, deleted_by = NULL WHERE id = :id', $table), ['id' => $id]);
    }

    /** @return list<mixed> when it was deleted, and by whom */
    private function deletion(string $table, string $id): array
    {
        return Vec\values($this->db()->fetchAssociative(Str\format('SELECT deleted_at, deleted_by FROM %s WHERE id = :id', $table), ['id' => $id]) ?: self::fail('no row'));
    }

    private function rows(string $table, string $id): int
    {
        return Type\int()->coerce($this->db()->fetchOne(Str\format('SELECT COUNT(*) FROM %s WHERE id = :id', $table), ['id' => $id]));
    }

    private function removed(string $at): int
    {
        return Type\int()->coerce($this->db()->fetchOne('SELECT COUNT(*) FROM guests WHERE event_id = :id AND removed_at = :at', ['id' => $this->event, 'at' => $at]));
    }

    private function sheetOf(KitchenCopy $copy): mixed
    {
        return Json\decode(Type\string()->coerce($this->db()->fetchOne('SELECT sheet::text FROM kitchen_copies WHERE id = :id', ['id' => $copy->getId()->toRfc4122()])));
    }

    /** @param list<string> $companions */
    private function guest(string $name, array $companions = []): string
    {
        return $this->idIn($this->send('POST', $this->guests(''), ['fullName' => $name, 'companions' => Vec\map($companions, static fn (string $companion): array => ['fullName' => $companion])]), 'guest');
    }

    /** @return list<string> their ids, in their places */
    private function companionsOf(string $guest): array
    {
        return Type\vec(Type\string())->coerce($this->db()->fetchFirstColumn('SELECT id FROM guests WHERE host_id = :id ORDER BY position', ['id' => $guest]));
    }

    /** @param list<array{id: string, fullName: string}> $companions */
    private function edit(string $guest, array $companions): void
    {
        $this->send('GET', $this->guests('/' . $guest));
        $etag = (string) $this->client->getResponse()->headers->get('ETag');
        $answer = $this->send('PUT', $this->guests('/' . $guest), ['fullName' => 'Adaeze', 'companions' => $companions], $etag);
        self::assertResponseIsSuccessful(Json\encode($answer));
    }

    /** @param non-empty-list<string> $people */
    private function seatAndFeed(array $people): void
    {
        $plan = '/api/events/' . $this->event . '/seating-plan';
        $this->send('POST', $plan, ['roomName' => 'Main hall', 'widthCm' => 2400, 'lengthCm' => 1800]);
        $tableId = Type\string()->coerce($this->send('POST', $plan . '/tables', ['shape' => 'round'])['tableId'] ?? null);
        $table = self::em()->find(SeatingTable::class, $tableId) ?? self::fail('no table');
        $course = new MenuCourse(self::em()->find(Event::class, $this->event) ?? self::fail('no event'), 'Main', null, 0);
        self::em()->persist($course);

        foreach ($people as $index => $id) {
            $person = self::em()->find(Guest::class, $id) ?? self::fail('no guest');
            self::em()->persist(new SeatAssignment($person, $table, $index + 1));
            self::em()->persist(new MealAnswer($person, $course, MealAnswerKind::ChefsChoice, null, null, [], []));
        }
        self::em()->flush();
    }

    /** @return array<string, list<array<string, mixed>>> the person's rows by table, as a backup taken now holds them */
    private function backUp(string $person): array
    {
        return [
            'guests' => $this->db()->fetchAllAssociative('SELECT to_jsonb(g) AS held FROM guests g WHERE id = :id', ['id' => $person]),
            'seat_assignments' => $this->db()->fetchAllAssociative('SELECT to_jsonb(s) AS held FROM seat_assignments s WHERE guest_id = :id', ['id' => $person]),
            'meal_answers' => $this->db()->fetchAllAssociative('SELECT to_jsonb(m) AS held FROM meal_answers m WHERE guest_id = :id', ['id' => $person]),
        ];
    }

    /** @param array<string, list<array<string, mixed>>> $backup */
    private function bringPersonBack(array $backup): void
    {
        foreach ($backup as $table => $rows) {
            foreach ($rows as $row) {
                $this->db()->executeStatement(Str\format('INSERT INTO %1$s SELECT * FROM jsonb_populate_record(NULL::%1$s, CAST(:held AS jsonb))', $table), ['held' => $row['held']]);
            }
        }
    }

    /** @return list<int> at the event */
    private function peopleSeatsAndMeals(): array
    {
        return Vec\map(
            ['SELECT COUNT(*) FROM guests WHERE event_id = :id', 'SELECT COUNT(*) FROM seat_assignments WHERE event_id = :id', 'SELECT COUNT(*) FROM meal_answers m JOIN guests g ON g.id = m.guest_id WHERE g.event_id = :id'],
            fn (string $sql): int => Type\int()->coerce($this->db()->fetchOne($sql, ['id' => $this->event])),
        );
    }

    /**
     * @param list<string> $ids
     *
     * @return list<mixed> the entries kept that name any of them
     */
    private function companionEntries(array $ids): array
    {
        $store = self::service(ObjectStore::class);

        return Vec\filter(
            Vec\map($store->keptUnder(DeletionRecords::PREFIX), static fn (string $key): mixed => Json\decode($store->readKept($key))),
            static fn (mixed $entry): bool => \is_array($entry) && \is_array($entry['ids']) && [] !== Dict\intersect($ids, Type\vec(Type\string())->coerce($entry['ids'])),
        );
    }

    private function guests(string $rest): string
    {
        return '/api/events/' . $this->event . '/guests' . $rest;
    }

    private function path(string $rest): string
    {
        return '/api/orgs/' . $this->organisation->getId()->toRfc4122() . $rest;
    }

    private function db(): Connection
    {
        return self::service(Connection::class);
    }

    /** @param array<string, mixed> $body */
    private function idIn(array $body, string $member): string
    {
        self::assertResponseStatusCodeSame(201, Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body[$member] ?? null)['id'];
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function send(string $method, string $path, ?array $body = null, ?string $ifMatch = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            ...(null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch]),
        ], content: null === $body ? null : Json\encode($body));
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }
}
