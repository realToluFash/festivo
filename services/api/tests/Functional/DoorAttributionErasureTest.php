<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Domain\Staff\Erasure\StaffingEraser;
use App\Entity\GuestDataRetention;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\RunsGuestDataRetention;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Contracts\Translation\TranslatorInterface;

/** sc-210692: the fixed run erases who recorded arrivals and added guests at the door, a year after the event ended, and keeps the arrivals. */
final class DoorAttributionErasureTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use RunsGuestDataRetention;

    private const string NOW = '2026-10-17T13:20:00+00:00';

    private const string RUN_AT = '2026-10-24T13:20:00+00:00';

    private const string NEXT_RUN_AT = '2026-10-31T13:20:00+00:00';

    private const string ENDED = '2025-10-24T13:20:00+00:00';

    private const string DOOR_OPEN = '2030-11-14T18:42:00+00:00';

    private string $eventId;

    private User $door;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->client->setServerParameter('HTTP_X_DEVICE_ID', 'door-phone-0123456789');
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->owner = $this->account('ada@lumen.pt', 'Europe/Lisbon');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Lumen', 'PT', 'Europe/Lisbon');
        self::em()->flush();
        $this->door = $this->member('bisi@lumen.pt', SeededRole::Admin, 'Europe/Lisbon');
        $this->eventId = $this->ended("Adunni & Femi's wedding", self::ENDED);
        self::em()->persist(new GuestDataRetention(self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone'), true));
        self::em()->flush();
    }

    #[Test]
    public function theRunErasesWhoRecordedEachArrivalAndAddedEachWalkInAndKeepsTheRest(): void
    {
        [$guest, $companion, $walkIn] = $this->night();
        $before = $this->people();
        $read = $this->doorList();
        self::assertSame(
            [[false, 'bisi@lumen.pt', 'ada@lumen.pt'], [false, 'ada@lumen.pt', 'ada@lumen.pt'], [true, 'bisi@lumen.pt', 'ada@lumen.pt']],
            Vec\map([$guest, $companion, $walkIn], static fn (string $id): array => [$before[$id]['walk_in'], $before[$id]['arrived_by'], $before[$id]['added_by']]),
        );
        self::assertStringContainsString('Person at bisi@lumen.pt', Json\encode($read));
        self::assertSame('Person at ada@lumen.pt', $this->added($walkIn));

        $this->runAt(self::NOW);
        $this->runAt(self::RUN_AT);

        self::assertSame(
            Dict\map($before, static fn (array $one): array => [...$one, 'arrived_by' => null, 'added_by' => true === $one['walk_in'] ? null : $one['added_by']]),
            $this->people(),
        );
        $after = $this->doorList();
        self::assertSame($read['count'], $after['count']);
        self::assertStringNotContainsString('Person at', Json\encode($after));
        self::assertSame(self::arrivals($read), self::arrivals($after));
        self::assertSame(Vec\fill(3, ['Erased guest', true]), self::names($after));
        self::assertSame([null, 'Person at ada@lumen.pt'], [$this->added($walkIn), $this->added($guest)], 'who added a guest to the list stays');
        self::assertNotNull($this->db()->fetchOne('SELECT door_attribution_erased_at FROM events WHERE id = :id', ['id' => $this->eventId]));
        self::assertSame([], $this->nextRun());
    }

    #[Test]
    #[DataProvider('sources')]
    public function anyOneOfThemAloneIsEnoughOnceTheGuestsAndStaffingWentAndIsStaffDataNoArchiveKeeps(string $source): void
    {
        $this->night();
        $this->goneEarlier();
        $this->unnamed();
        self::assertSame(1, $this->db()->executeStatement($source, ['user' => $this->owner->getId()->toRfc4122(), 'event' => $this->eventId]));

        $this->runAt(self::NOW);

        self::assertSame([[false, false, false, true]], $this->nextRun());
        $notices = $this->notices();
        self::assertSame(['ada@lumen.pt', 'bisi@lumen.pt'], Vec\sort(Vec\map($notices, static fn (array $notice): string => $notice['address'])));

        foreach ($notices as ['subject' => $subject, 'body' => $body]) {
            self::assertStringContainsString('Staff data deletion', $subject);
            $lines = Str\split($body, "\n\n");
            self::assertMatchesRegularExpression('/^· .+ · Staff data$/u', $lines[2]);
            self::assertSame([$this->line('doorGone'), $this->line('gone'), $this->line('noHold'), '--'], Vec\slice($lines, 3, 4));
        }

        $this->runAt(self::RUN_AT);
        self::assertSame(0, $this->named());
    }

    /** @return iterable<string, array{string}> */
    public static function sources(): iterable
    {
        yield 'a guest\'s arrival' => ['UPDATE guests SET arrived_by_id = :user WHERE event_id = :event AND arrived_at IS NOT NULL AND host_id IS NULL AND NOT walk_in'];
        yield 'a companion\'s arrival' => ['UPDATE guests SET arrived_by_id = :user WHERE event_id = :event AND host_id IS NOT NULL'];
        yield 'who added a walk-in' => ['UPDATE guests SET added_by_id = :user WHERE event_id = :event AND walk_in'];
    }

    #[Test]
    public function whoAddedAGuestToTheListIsNotDue(): void
    {
        $this->goneEarlier();
        self::assertSame(1, (int) $this->db()->fetchOne('SELECT COUNT(*) FROM guests WHERE event_id = :id AND added_by_id IS NOT NULL', ['id' => $this->eventId]));

        $this->runAt(self::NOW);

        self::assertSame([[], []], [$this->nextRun(), $this->notices()]);
    }

    #[Test]
    public function aMixedNoticeSaysItOnEachEventItIsDueForAndPutsItBeforeTheServiceReport(): void
    {
        $this->night();
        $this->request();
        $this->ended('Guests alone', '2025-10-23T13:20:00+00:00');
        $this->runAt(self::NOW);

        self::assertSame([[true, false, false, false], [true, false, true, true]], $this->nextRun());

        foreach ($this->notices() as ['address' => $address, 'body' => $body]) {
            $lines = Str\split($body, "\n\n");
            self::assertStringEndsWith('· Guest data', $lines[2]);
            self::assertStringEndsWith('· Guest and staff data', $lines[3]);
            self::assertSame([$this->line('doorGone'), $this->line('noServiceReport'), $this->line('whatMixed'), $this->line('whatStaffService')], Vec\slice($lines, 4, 4));
            self::assertStringContainsString($this->line('export'), $body);
            self::assertStringNotContainsString('data-and-control/export', $body, $address);
            self::assertStringNotContainsString('to export all data', $body, $address);
        }
    }

    #[Test]
    public function aRunOfGuestsAndTheDoorSaysNothingOfHoursPayOrTheArchive(): void
    {
        $this->night();
        $this->runAt(self::NOW);

        self::assertSame([[true, false, false, true]], $this->nextRun());

        foreach ($this->notices() as ['body' => $body]) {
            self::assertStringContainsString($this->line('doorGone'), $body);
            self::assertStringContainsString($this->line('export'), $body);
            self::assertStringNotContainsString($this->line('whatStaff'), $body);
            self::assertStringNotContainsString($this->line('whatStaffService'), $body);
            self::assertStringNotContainsStringIgnoringCase('export all data', $body);
        }
    }

    #[Test]
    public function withOtherStaffingDueEachRoleIsSentToTheArchiveForThat(): void
    {
        $this->night();
        $this->sent('POST', '/schedule/items', ['title' => 'Last dance', 'startsAt' => '2030-11-14T20:00', 'lengthMinutes' => 10, 'place' => '', 'ownerName' => 'Ifeoma Nduka', 'ownerRole' => 'DJ', 'note' => '', 'fixedTime' => false, 'showToGuests' => false], 201);
        $this->runAt(self::NOW);

        self::assertSame([[true, true, false, true]], $this->nextRun());
        $bodies = Dict\from_entries(Vec\map($this->notices(), static fn (array $notice): array => [$notice['address'], $notice['body']]));

        foreach ($bodies as $address => $body) {
            self::assertStringContainsString($this->line('doorGone'), $body);
            self::assertStringContainsString($this->line('whatStaff'), $body);
            self::assertSame('ada@lumen.pt' === $address, Str\contains($body, 'data-and-control/export'));
            self::assertSame('bisi@lumen.pt' === $address, Str\contains($body, 'ask an owner of Lumen to export all data'));
        }
    }

    #[Test]
    public function aNoticeThatDidNotNameItLeavesItForItsOwnNotice(): void
    {
        $this->night();
        $this->runAt(self::NOW);
        $this->db()->executeStatement("UPDATE guest_data_retentions SET run_door_event_ids = '[]'");
        self::em()->clear();

        $this->runAt(self::RUN_AT);
        self::assertGreaterThan(0, $this->named());
        self::assertSame([[false, false, false, true]], $this->nextRun());

        $this->runAt(self::NEXT_RUN_AT);
        self::assertSame(0, $this->named());
    }

    #[Test]
    public function anArrivalRecordedAfterTheNoticeOnAnEventItDidNotNameWaitsForTheNext(): void
    {
        $this->runAt(self::NOW);
        self::assertSame([[true, false, false, false]], $this->nextRun());
        $this->night();

        $this->runAt(self::RUN_AT);

        self::assertGreaterThan(0, $this->named());
        self::assertSame([[false, false, false, true]], $this->nextRun());
    }

    #[Test]
    public function anEventASecondShortOfAYearKeepsThem(): void
    {
        $this->night('2025-10-24T13:20:01+00:00');

        $this->runAt(self::NOW);
        self::assertSame([], $this->notices());
        $this->runAt(self::RUN_AT);

        self::assertGreaterThan(0, $this->named());
    }

    #[Test]
    public function aContractStartingBetweenTheNoticeAndTheRunErasesNothing(): void
    {
        $this->night();
        $this->runAt(self::NOW);
        $this->moveTo(Plan::Enterprise);

        $this->runAt(self::RUN_AT);

        self::assertGreaterThan(0, $this->named());
    }

    #[Test]
    public function anEventDeletedBetweenTheNoticeAndTheRunKeepsThemAndIsNotNamedAgain(): void
    {
        $this->night();
        $this->goneEarlier();
        $this->runAt(self::NOW);
        self::assertSame([[false, false, false, true]], $this->nextRun());
        $before = $this->people();
        $this->db()->executeStatement('UPDATE events SET deleted_at = :at WHERE id = :id', ['at' => '2026-10-18 09:00:00', 'id' => $this->eventId]);
        self::em()->clear();

        $this->runAt(self::RUN_AT);

        self::assertGreaterThan(0, $this->named());
        self::assertSame($before, $this->people());
        self::assertSame(0, $this->db()->fetchOne('SELECT COUNT(*) FROM audit_entries WHERE action = :ran', ['ran' => GuestDataRetentions::RAN]), 'nor is it logged as erased');
        self::assertSame([], $this->nextRun());
    }

    #[Test]
    public function aLateArrivalOrWalkInIsKeptWithNobodyNamedAndSentAgainChangesNothing(): void
    {
        $this->night();
        $this->runAt(self::NOW);
        $this->runAt(self::RUN_AT);
        $this->reopened();

        $guest = $this->guest($this->eventId, 'Bisi Adewale', null);
        $late = ['guestId' => $guest, 'arrivedAt' => '2030-11-14T18:30:00+00:00'];
        $read = $this->sent('POST', '/check-in/arrivals', $late);
        self::assertStringNotContainsString('Person at', Json\encode($read));
        self::assertSame($read, $this->sent('POST', '/check-in/arrivals', $late));
        $added = $this->sent('POST', '/check-in/walk-ins', ['fullName' => 'Late Lawal'], 201);
        self::assertStringNotContainsString('Person at', Json\encode($added));
        $walkIn = Type\shape(['id' => Type\string()])->coerce($added['walkIn'] ?? null)['id'];
        $this->sent('POST', '/check-in/walk-ins', ['fullName' => 'Late Lawal'], 409);

        $people = $this->people();
        self::assertSame(['2030-11-14 18:30:00', false], [$people[$guest]['arrived_at'], $people[$guest]['walk_in']]);
        self::assertSame(['2030-11-14 18:42:00', true], [$people[$walkIn]['arrived_at'], $people[$walkIn]['walk_in']]);
        self::assertSame(0, $this->named());
    }

    #[Test]
    public function aRestoredBackupLosesThemAgain(): void
    {
        $this->night();
        $this->runAt(self::NOW);
        $this->runAt(self::RUN_AT);
        $ids = ['user' => $this->owner->getId()->toRfc4122(), 'event' => $this->eventId];
        $this->db()->executeStatement('UPDATE events SET door_attribution_erased_at = NULL WHERE id = :event', ['event' => $this->eventId]);
        $this->db()->executeStatement('UPDATE guests SET arrived_by_id = :user, added_by_id = :user WHERE event_id = :event AND arrived_at IS NOT NULL', $ids);
        self::assertGreaterThan(0, $this->named());

        self::service(StaffingEraser::class)->replayKept();
        self::service(StaffingEraser::class)->replayKept();

        self::assertSame(0, $this->named());
        self::assertNotNull($this->db()->fetchOne('SELECT door_attribution_erased_at FROM events WHERE id = :id', ['id' => $this->eventId]));
    }

    #[Test]
    public function anotherEventKeepsWhoRecordedItsArrivals(): void
    {
        $this->night();
        $first = $this->eventId;
        $this->eventId = $this->ended('Later', '2026-10-01T13:20:00+00:00');
        $this->night('2026-10-01T13:20:00+00:00');

        $this->runAt(self::NOW);
        $this->runAt(self::RUN_AT);

        self::assertGreaterThan(0, $this->named());
        $this->eventId = $first;
        self::assertSame(0, $this->named());
    }

    /** @return array{string, string, string} a guest the admin marked arrived, their companion the owner did, and a walk-in the owner added and the admin marked arrived */
    private function night(string $ended = self::ENDED): array
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => 'Adaeze Obi', 'companions' => [['fullName' => 'Obi Obi']]]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $guest = Type\shape(['id' => Type\string(), 'companions' => Type\vec(Type\shape(['id' => Type\string()], true))], true)->coerce($body['guest'] ?? null);
        $companion = $guest['companions'][0]['id'];
        $this->reopened();
        $this->sent('POST', '/check-in/arrivals', ['guestId' => $guest['id']], by: $this->door);
        $this->sent('POST', '/check-in/arrivals', ['guestId' => $companion]);
        $walkIn = Type\shape(['id' => Type\string()])->coerce($this->sent('POST', '/check-in/walk-ins', ['fullName' => 'Kemi Olatunji'], 201)['walkIn'] ?? null)['id'];
        $this->sent('DELETE', '/check-in/arrivals/' . $walkIn);
        $this->sent('POST', '/check-in/arrivals', ['guestId' => $walkIn], by: $this->door);
        $this->db()->executeStatement('UPDATE events SET ended_at = :at WHERE id = :id', ['at' => new DateTimeImmutable($ended)->format('Y-m-d H:i:s'), 'id' => $this->eventId]);
        self::mockTime(new DateTimeImmutable(self::NOW));
        self::em()->clear();

        return [$guest['id'], $companion, $walkIn];
    }

    private function reopened(): void
    {
        $this->db()->executeStatement('UPDATE events SET ended_at = NULL WHERE id = :id', ['id' => $this->eventId]);
        self::mockTime(new DateTimeImmutable(self::DOOR_OPEN));
        self::em()->clear();
    }

    /** As a run before this one left the event, with nothing of its guests or its staffing to erase. */
    private function goneEarlier(): void
    {
        $this->db()->executeStatement('UPDATE guests SET erased_at = NOW(), link_token = NULL, check_in_code = NULL WHERE event_id = :id', ['id' => $this->eventId]);
        $this->db()->executeStatement('UPDATE events SET staffing_erased_at = NOW() WHERE id = :id', ['id' => $this->eventId]);
        self::em()->clear();
    }

    private function unnamed(): void
    {
        $this->db()->executeStatement('UPDATE guests SET arrived_by_id = NULL, added_by_id = NULL WHERE event_id = :id', ['id' => $this->eventId]);
    }

    /** A request at a table nobody started service for, so its event has service names due and no report. */
    private function request(): void
    {
        $this->db()->executeStatement(
            "INSERT INTO guest_requests (id, event_id, raised_by_id, table_key, kind, words, opened_at) VALUES (gen_random_uuid(), :event, :user, 'table-1', 'table', 'More napkins', NOW())",
            ['event' => $this->eventId, 'user' => $this->owner->getId()->toRfc4122()],
        );
    }

    /** @return array<string, array<string, mixed>> each guest's arrival and who is named on it, by id */
    private function people(): array
    {
        $rows = $this->db()->fetchAllAssociative(
            <<<'SQL'
                SELECT g.id, g.arrived_at, g.walk_in,
                       (SELECT e.address FROM email_addresses e WHERE e.user_id = g.arrived_by_id) AS arrived_by,
                       (SELECT e.address FROM email_addresses e WHERE e.user_id = g.added_by_id) AS added_by
                FROM   guests g
                WHERE  g.event_id = :id
                ORDER BY g.id
                SQL,
            ['id' => $this->eventId],
        );

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [Type\string()->coerce($row['id']), $row]));
    }

    private function named(): int
    {
        return (int) $this->db()->fetchOne('SELECT COUNT(*) FROM guests WHERE event_id = :id AND (arrived_by_id IS NOT NULL OR (walk_in AND added_by_id IS NOT NULL))', ['id' => $this->eventId]);
    }

    /** @return array<string, mixed> */
    private function doorList(): array
    {
        return $this->sent('GET', '/check-in');
    }

    /**
     * @param array<string, mixed> $read
     *
     * @return list<array{string, bool, ?string, list<?string>}> each guest, whether they walked in, and when they and their companions arrived
     */
    private static function arrivals(array $read): array
    {
        $arrival = Type\nullable(Type\shape(['at' => Type\string()], true));
        $guests = Type\vec(Type\shape(['id' => Type\string(), 'walkIn' => Type\bool(), 'arrival' => $arrival, 'companions' => Type\vec(Type\shape(['arrival' => $arrival], true))], true))->coerce($read['guests'] ?? null);

        return Vec\map($guests, static fn (array $one): array => [$one['id'], $one['walkIn'], $one['arrival']['at'] ?? null, Vec\map($one['companions'], static fn (array $companion): ?string => $companion['arrival']['at'] ?? null)]);
    }

    /**
     * @param array<string, mixed> $read
     *
     * @return list<array{?string, bool}>
     */
    private static function names(array $read): array
    {
        $guests = Type\vec(Type\shape(['fullName' => Type\nullable(Type\string()), 'erased' => Type\bool()], true))->coerce($read['guests'] ?? null);

        return Vec\map($guests, static fn (array $one): array => [$one['fullName'], $one['erased']]);
    }

    private function added(string $guest): ?string
    {
        $details = Type\shape(['added' => Type\shape(['by' => Type\nullable(Type\string())], true)], true)->coerce($this->sent('GET', '/guests/' . $guest)['guest'] ?? null);

        return $details['added']['by'];
    }

    /** @return list<array{bool, bool, bool, bool}> each event's guests, staffing, service and door */
    private function nextRun(): array
    {
        $run = Type\nullable(Type\shape(['events' => Type\vec(Type\shape(['guests' => Type\bool(), 'staffing' => Type\bool(), 'service' => Type\bool(), 'door' => Type\bool()], true))], true))->coerce($this->as($this->owner, 'GET', $this->path())['nextRun'] ?? null);

        return Vec\map($run['events'] ?? [], static fn (array $event): array => [$event['guests'], $event['staffing'], $event['service'], $event['door']]);
    }

    private function line(string $key): string
    {
        return self::service(TranslatorInterface::class)->trans('retentionNotice.' . $key, [], 'emails', 'en');
    }

    private function runAt(string $instant): void
    {
        self::mockTime(new DateTimeImmutable($instant));
        self::service(GuestDataRetentions::class)->runDue();
        self::em()->clear();
    }

    /** @return array<string, mixed> */
    private function sent(string $method, string $tail, mixed $body = null, int $status = 200, ?User $by = null): array
    {
        $answer = $this->as($by ?? $this->owner, $method, '/api/events/' . $this->eventId . $tail, $body);
        self::assertSame($status, $this->statusCode(), $method . ' ' . $tail . ' ' . Json\encode($answer));

        return $answer;
    }

    private function db(): Connection
    {
        return self::service(Connection::class);
    }
}
