<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Messaging\Model\Audience;
use App\Domain\Messaging\Model\Trigger;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Organisation\Retention\GuestDataRetentions;
use App\Domain\Staff\Absence\ShiftAbsenceNotice;
use App\Domain\Staff\Erasure\StaffingEraser;
use App\Entity\DoorCode;
use App\Entity\Event;
use App\Entity\GuestDataRetention;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\Permission;
use App\Enum\Plan;
use App\Tests\ApiTestCase;
use App\Tests\Traits\RunsGuestDataRetention;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** The fixed retention run erases who worked an event, their hours and their pay with its guests, and keeps the plan (sc-206777). */
final class StaffingErasureTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use RunsGuestDataRetention;

    private const string NOW = '2026-10-17T13:20:00+00:00';

    private const string RUN_AT = '2026-10-24T13:20:00+00:00';

    private const string ENDED = '2025-10-24T13:20:00+00:00';

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable(self::NOW));
        $this->owner = $this->account('ada@lumen.pt', 'Europe/Lisbon');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Lumen', 'PT', 'Europe/Lisbon');
        self::em()->flush();
        $this->eventId = $this->ended("Adunni & Femi's wedding", self::ENDED);
        self::em()->persist(new GuestDataRetention(self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('gone'), true));
        self::em()->flush();
    }

    #[Test]
    public function theRunErasesNamesHoursAndPayAndKeepsThePlanAndTheHoursTogether(): void
    {
        [$shift, $worked] = $this->staffed(['Kunle Ajayi' => 240, 'Sade Lawal' => 180]);

        $this->erased();

        self::assertSame([0, 0, 0, 0], Vec\map(
            ['staff_members WHERE event_id = :id', 'staff_rates WHERE event_id = :id', 'shift_attendances a JOIN staff_shifts s ON s.id = a.shift_id JOIN staff_jobs j ON j.id = s.job_id WHERE j.event_id = :id', 'staff_shift_people WHERE shift_id = :shift AND :id <> \'\''],
            fn (string $from): int => $this->rows($from, $shift),
        ));
        $hours = $this->get('/staff/hours');
        self::assertSame([true, 420, []], [$hours['erased'], $hours['keptMinutes'], $hours['rows']]);
        $rates = $this->get('/budget/staff-rates');
        self::assertSame([true, 420, null, []], [$rates['erased'], $rates['keptMinutes'], $rates['headline'], $rates['own']]);
        $staff = $this->get('/staff');
        self::assertSame([true, []], [$staff['erased'], $staff['staff']]);
        self::assertStringContainsString($shift, Json\encode($staff), 'the shift stays');
        self::assertStringNotContainsString($worked, Json\encode([$staff, $hours, $rates]));
        self::assertSame(
            ['events' => [null, [$this->eventId]], 'eventCount' => [null, 1], 'guestCount' => [null, 1], 'staffingEventCount' => [null, 1]],
            $this->audited(GuestDataRetentions::RAN)->getChanges(),
        );
    }

    /** @param array<string, int> $minutes */
    #[Test]
    #[DataProvider('totals')]
    public function theHoursTogetherAreKeptOnlyWhenTheyAreNotOnePersons(array $minutes, ?int $kept): void
    {
        $this->staffed($minutes);

        $this->erased();

        self::assertSame([true, $kept], [$this->get('/staff/hours')['erased'], $this->get('/staff/hours')['keptMinutes']]);
    }

    /** @return iterable<string, array{array<string, int>, ?int}> */
    public static function totals(): iterable
    {
        yield 'two people worked' => [['Kunle Ajayi' => 240, 'Sade Lawal' => 60], 300];
        yield 'one worked and one never clocked in' => [['Kunle Ajayi' => 240, 'Sade Lawal' => 0], null];
        yield 'nobody clocked in' => [['Kunle Ajayi' => 0, 'Sade Lawal' => 0], 0];
    }

    #[Test]
    public function anEventWithNoGuestsLeftIsStillInTheRunForItsScheduleOwners(): void
    {
        self::service(Connection::class)->executeStatement('DELETE FROM guests WHERE event_id = :id', ['id' => $this->eventId]);
        $item = $this->item('First dance', 'Ifeoma Nduka', 'DJ');
        self::service(GuestDataRetentions::class)->runDue();

        $events = Type\shape(['events' => Type\vec(Type\shape(['guests' => Type\bool(), 'staffing' => Type\bool()], true))], true)->coerce($this->as($this->owner, 'GET', $this->path())['nextRun'])['events'];
        self::assertSame([[false, true]], Vec\map($events, static fn (array $event): array => [$event['guests'], $event['staffing']]));
        $notice = $this->notices()[0] ?? self::fail('no notice');
        self::assertStringContainsString('Staff data deletion', $notice['subject']);
        self::assertStringNotContainsString('each guest’s name', $notice['body']);

        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::service(GuestDataRetentions::class)->runDue();

        $schedule = Type\vec(Type\shape(['id' => Type\string(), 'ownerName' => Type\nullable(Type\string()), 'ownerRole' => Type\nullable(Type\string())], true))->coerce($this->schedule()['items']);
        self::assertSame([[$item, null, 'DJ']], Vec\map($schedule, static fn (array $row): array => [$row['id'], $row['ownerName'], $row['ownerRole']]));
        self::assertTrue($this->schedule()['staffingErased']);
    }

    #[Test]
    public function aMixedNoticeNamesWhatEachEventLosesAndAGuestOnlyOneSaysNothingOfStaff(): void
    {
        $this->staffed(['Kunle Ajayi' => 240]);
        self::service(GuestDataRetentions::class)->runDue();

        $notice = $this->notices()[0] ?? self::fail('no notice');
        self::assertStringContainsString('Guest and staff data deletion', $notice['subject']);
        self::assertStringContainsString('Guest and staff data', $notice['body']);
        self::assertStringContainsString('data-and-control/export', $notice['body'], 'the owner is sent to Export all data');
    }

    #[Test]
    public function thePayIsLeftOutOfTheBudgetAndNeverReadsAsNothing(): void
    {
        $this->staffed(['Kunle Ajayi' => 240, 'Sade Lawal' => 180]);
        $staffLine = $this->line(['label' => 'Staff', 'category' => 'staffing', 'basis' => 'per_staff_hour']);
        $flowers = $this->line(['label' => 'Flowers', 'category' => 'flowers', 'basis' => 'fixed', 'amount' => '500', 'currency' => 'NGN']);
        $payer = Type\shape(['id' => Type\string()], true)->coerce($this->sent('POST', '/budget/payers', ['name' => 'Mr and Mrs Obi'], 201)['payer'] ?? null)['id'];
        $this->sent('PUT', '/budget/payers/splits', ['lineIds' => [$staffLine, $flowers], 'split' => ['mode' => 'percent', 'shares' => [['payerId' => $payer, 'percent' => '100']]]]);
        $this->sent('PUT', '/budget/ceiling', ['whole' => '1000']);

        $this->erased();

        $budget = $this->get('/budget');
        self::assertSame([true, true, '500.00', null], [$budget['staffingErased'], $budget['staffPayExcluded'], $budget['confirmed'], $budget['staff']]);
        $costs = Dict\from_entries(Vec\map(Type\vec(Type\shape(['id' => Type\string(), 'erased' => Type\bool(), 'cost' => Type\mixed()], true))->coerce($budget['lines']), static fn (array $line): array => [$line['id'], [$line['erased'], $line['cost']]]));
        self::assertSame([true, null], $costs[$staffLine]);
        self::assertSame(['amount' => '1000.00', 'state' => 'not_compared', 'confirmed' => null, 'potential' => null], Type\shape(['whole' => Type\mixed()], true)->coerce($budget['ceiling'])['whole']);

        $payers = $this->get('/budget/payers');
        self::assertSame([true, ['confirmed' => '500.00', 'potential' => '500.00']], [$payers['staffPayExcluded'], $payers['total']]);

        foreach ([
            ['PUT', '/budget/lines/' . $staffLine, ['label' => 'Crew', 'category' => 'staffing', 'basis' => 'per_staff_hour']],
            ['DELETE', '/budget/lines/' . $staffLine, null],
            ['DELETE', '/budget/payers/' . $payer, null],
            ['PUT', '/budget/payers/splits', ['lineIds' => [$flowers, $staffLine], 'split' => ['mode' => 'percent', 'shares' => [['payerId' => $payer, 'percent' => '100']]]]],
        ] as [$method, $path, $body]) {
            $this->refused($method, $path, $body);
        }

        $this->sent('DELETE', '/budget/lines/' . $flowers, null, 204);
        $alone = $this->get('/budget');
        self::assertSame([null, null], [$alone['confirmed'], $alone['potential']], 'staff time alone is not a budget of 0');
        self::assertNull($this->get('/budget/payers')['total']);
        $plan = Type\shape(['planned' => Type\nullable(Type\string()), 'staffPayExcluded' => Type\bool()], true)->coerce($this->get('/budget/against-plan'));
        self::assertSame([null, true], [$plan['planned'], $plan['staffPayExcluded']]);
    }

    #[Test]
    public function nothingNamedCanBePutBackOnceErased(): void
    {
        [$shift, $worked] = $this->staffed(['Kunle Ajayi' => 240, 'Sade Lawal' => 180]);
        $item = $this->item('First dance', 'Ifeoma Nduka', 'DJ');
        $this->erased();

        $this->refused('POST', '/staff', ['fullName' => 'Tolu Bello', 'job' => $this->jobId()]);
        $this->refused('PUT', '/staff/shifts/' . $shift . '/people/' . $worked, null);
        $this->refused('PUT', '/staff/hours/' . $shift . '/' . $worked, ['in' => '2025-10-23T18:00', 'out' => null]);
        $this->refused('PUT', '/budget/staff-rates/jobs/' . $this->jobId(), ['kind' => 'hourly', 'amount' => '10', 'currency' => 'NGN']);
        $this->refused('POST', '/schedule/items', [...self::DANCE, 'ownerName' => 'Ifeoma Nduka']);

        $this->client->setServerParameter('HTTP_IDEMPOTENCY_KEY', 'a-first-press-of-start');
        $started = $this->sent('POST', '/schedule/items/' . $item . '/presses', ['kind' => 'start']);
        self::assertNotSame([], $started);
        self::assertSame([['name' => null, 'by' => null]], self::service(Connection::class)->fetchAllAssociative('SELECT pressed_by_name AS name, pressed_by_id AS by FROM schedule_presses WHERE event_id = :id', ['id' => $this->eventId]));
    }

    #[Test]
    public function aRestoredBackupErasesTheStaffingAgainAndKeepsTheHoursTheRunKept(): void
    {
        $this->staffed(['Kunle Ajayi' => 240, 'Sade Lawal' => 180]);
        $this->erased();
        $connection = self::service(Connection::class);
        $connection->executeStatement('UPDATE events SET staffing_erased_at = NULL, kept_worked_minutes = NULL WHERE id = :id', ['id' => $this->eventId]);
        $connection->executeStatement("INSERT INTO staff_members (id, event_id, job_id, full_name, created_at, updated_at) SELECT gen_random_uuid(), event_id, id, 'Kunle Ajayi', NOW(), NOW() FROM staff_jobs WHERE event_id = :id LIMIT 1", ['id' => $this->eventId]);

        self::assertGreaterThanOrEqual(1, self::service(StaffingEraser::class)->replayKept());
        self::em()->clear();

        self::assertSame(0, $this->rows('staff_members WHERE event_id = :id', ''));
        self::assertSame(420, $this->get('/staff/hours')['keptMinutes']);
    }

    #[Test]
    public function aNoticeSentBeforeStaffingWasCoveredErasesGuestsAndLeavesStaffingForItsOwnNotice(): void
    {
        $this->staffed(['Kunle Ajayi' => 240]);
        self::service(GuestDataRetentions::class)->runDue();
        self::service(Connection::class)->executeStatement("UPDATE guest_data_retentions SET run_staffing_event_ids = '[]'");
        self::em()->clear();

        $this->runAt(self::RUN_AT);
        self::assertSame([1, 0], [$this->rows('staff_members WHERE event_id = :id', ''), $this->rows('guests WHERE event_id = :id AND erased_at IS NULL', '')]);
        self::assertStringContainsString('Staff data deletion', Iter\last($this->notices())['subject'] ?? '');

        $this->runAt('2026-10-31T13:20:00+00:00');
        self::assertSame(0, $this->rows('staff_members WHERE event_id = :id', ''));
    }

    #[Test]
    public function anEventADayShortOfAYearAtTheRunIsNotNamedAndKeepsItsStaffing(): void
    {
        $this->staffed(['Kunle Ajayi' => 240]);
        self::service(Connection::class)->executeStatement("UPDATE events SET ended_at = '2025-10-24 13:20:01' WHERE id = :id", ['id' => $this->eventId]);

        self::service(GuestDataRetentions::class)->runDue();
        self::assertSame([], $this->notices());
        $this->runAt(self::RUN_AT);

        self::assertSame(1, $this->rows('staff_members WHERE event_id = :id', ''));
    }

    #[Test]
    public function whoPressedAnItemIsEnoughToPutAnEventInTheRun(): void
    {
        self::service(Connection::class)->executeStatement('DELETE FROM guests WHERE event_id = :id', ['id' => $this->eventId]);
        $item = $this->item('First dance', '', 'DJ');
        $this->press($item, 'start', 'before');

        $this->erased();

        self::assertSame([[null, null]], $this->pressedBy());
    }

    #[Test]
    public function aContractStartingBetweenTheNoticeAndTheRunErasesNothing(): void
    {
        $this->staffed(['Kunle Ajayi' => 240]);
        self::service(GuestDataRetentions::class)->runDue();
        $this->moveTo(Plan::Enterprise);

        $this->runAt(self::RUN_AT);

        self::assertSame(1, $this->rows('staff_members WHERE event_id = :id', ''));
    }

    #[Test]
    public function aPressSentAgainAfterTheErasureIsAnsweredAsItWasAndMadeOnce(): void
    {
        $item = $this->item('First dance', 'Ifeoma Nduka', 'DJ');
        $this->press($item, 'start', 'before');
        $this->erased();
        $before = $this->press($item, 'start', 'before');

        self::assertStringNotContainsString('Ifeoma', Json\encode($before));
        self::assertSame([[null, null]], $this->pressedBy(), 'one press, and nobody\'s');
        $this->press($item, 'done', 'before', 422);
        self::assertSame(ErrorCode::IdempotencyKeyReused->value, $this->code());

        $refused = $this->press($item, 'start', 'other', 409);
        self::assertArrayNotHasKey('superseded_by', $refused);
        self::assertSame('This item has already started.', $refused['title']);

        $this->press($item, 'done', 'finish');
        $this->press($item, 'done', 'finish');
        self::assertSame([[null, null], [null, null], [null, null]], $this->pressedBy(), 'the start, the refused start and one finish');
    }

    #[Test]
    public function aSkipSentTwiceOnAnErasedEventIsOnePressOfNobodys(): void
    {
        $item = $this->item('First dance', 'Ifeoma Nduka', 'DJ');
        $this->erased();

        $first = $this->press($item, 'skip', 'skip');
        self::assertSame($first, $this->press($item, 'skip', 'skip'));
        self::assertSame([[null, null]], $this->pressedBy());
    }

    #[Test]
    public function aSharedBudgetAndTheMarginCarryNothingOfTheErasedPay(): void
    {
        $this->staffed(['Kunle Ajayi' => 240, 'Sade Lawal' => 180]);
        $staffLine = $this->line(['label' => 'Staff', 'category' => 'staffing', 'basis' => 'per_staff_hour']);
        $payer = Type\shape(['id' => Type\string()], true)->coerce($this->sent('POST', '/budget/payers', ['name' => 'Mr and Mrs Obi'], 201)['payer'] ?? null)['id'];
        $rest = Type\shape(['id' => Type\string()], true)->coerce($this->sent('POST', '/budget/payers', ['name' => 'Aunt Funmi'], 201)['payer'] ?? null)['id'];
        $this->sent('PUT', '/budget/payers/splits', ['lineIds' => [$staffLine], 'split' => ['mode' => 'fixed', 'amounts' => [['payerId' => $payer, 'amount' => '33.33']], 'restId' => $rest], 'currency' => 'NGN']);
        $token = Type\string()->coerce($this->sent('POST', '/budget/share-links', ['scope' => 'payer', 'payerId' => $payer], 201)['token'] ?? null);

        $this->erased();

        $this->client->request('POST', '/api/budget-shares/page', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode(['token' => $token]));
        $share = Type\dict(Type\string(), Type\mixed())->coerce($this->last()['share'] ?? null);
        self::assertSame([null, true], [$share['total'], $share['staffPayExcluded']]);
        self::assertStringNotContainsString('33.33', Json\encode([$share, $this->get('/budget/payers')]));
        self::assertSame([$payer, $rest], Type\vec(Type\shape(['payerIds' => Type\vec(Type\string())], true))->coerce($this->get('/budget/payers')['lines'])[0]['payerIds']);

        $this->moveTo(Plan::Enterprise);
        $this->refused('GET', '/budget/margin', null);
    }

    #[Test]
    public function aStoredAbsenceNoticeLosesItsNameAndIsNeverSentLateButAnotherEventsKeepsIt(): void
    {
        $this->staffed(['Kunle Ajayi' => 240]);
        $other = $this->ended('A later wedding', '2026-09-01T10:00:00+00:00');

        foreach ([$this->eventId, $other] as $id) {
            $event = self::em()->find(Event::class, Uuid::fromString($id)) ?? self::fail('gone');
            self::service(NotificationScheduler::class)->schedule(
                ShiftAbsenceNotice::NAME,
                'absence:' . $id,
                'absence:' . $id,
                Trigger::at(new DateTimeImmutable('2026-12-01T00:00:00+00:00')),
                Audience::membersOfEvent($this->organisation->getId(), $event->getId(), Permission::StaffManage),
                ShiftAbsenceNotice::payload($event, 'Kunle Ajayi', 'Bartender', $event->getStartsAt(), $event->getEndsAt(), true),
                $event,
            );
        }

        self::em()->flush();
        $this->erased();

        $named = static fn (string $id): array => self::service(Connection::class)->fetchAllNumeric("SELECT payload ->> 'name', finished_at IS NOT NULL FROM scheduled_notifications WHERE event_id = :id AND type = :type", ['id' => $id, 'type' => ShiftAbsenceNotice::NAME]);
        self::assertSame([[null, true]], $named($this->eventId));
        self::assertSame([['Kunle Ajayi', false]], $named($other));
    }

    #[Test]
    public function anOldDoorCodeLetsNobodyInOnceErased(): void
    {
        $this->staffed(['Kunle Ajayi' => 240]);
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('gone');
        $event = self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('gone');
        self::em()->persist(new DoorCode($event, 'K7QM2XRP', EventRole::CanView, null, 40, new DateTimeImmutable('2031-01-01T00:00:00+00:00'), $owner));
        self::em()->flush();
        $this->erased();

        $this->as($this->owner, 'POST', '/api/door-codes/K7QM2XRP/redeem', []);

        self::assertSame([409, ErrorCode::StaffingErased->value], [$this->statusCode(), $this->code()]);
        self::assertSame(0, $this->rows('event_people WHERE event_id = :id AND door_code_id IS NOT NULL', ''));
    }

    private function runAt(string $instant): void
    {
        self::mockTime(new DateTimeImmutable($instant));
        self::service(GuestDataRetentions::class)->runDue();
        self::em()->clear();
    }

    /** @return array<string, mixed> */
    private function press(string $item, string $kind, string $key, int $status = 200): array
    {
        $this->client->setServerParameter('HTTP_IDEMPOTENCY_KEY', $key . '-press-of-the-night');

        return $this->sent('POST', '/schedule/items/' . $item . '/presses', ['kind' => $kind], $status);
    }

    /** @return list<list<mixed>> */
    private function pressedBy(): array
    {
        return self::service(Connection::class)->fetchAllNumeric('SELECT pressed_by_id, pressed_by_name FROM schedule_presses WHERE event_id = :id', ['id' => $this->eventId]);
    }

    /** @return array<string, mixed> */
    private function schedule(): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce($this->get('/schedule')['schedule'] ?? null);
    }

    private const array DANCE = ['title' => 'Last dance', 'startsAt' => '2030-11-14T20:00', 'lengthMinutes' => 10, 'place' => '', 'ownerRole' => 'DJ', 'note' => '', 'fixedTime' => false, 'showToGuests' => false];

    private function item(string $title, string $owner, string $role): string
    {
        $this->sent('POST', '/schedule/items', [...self::DANCE, 'title' => $title, 'ownerName' => $owner, 'ownerRole' => $role], 201);

        return Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT id FROM schedule_items WHERE event_id = :id', ['id' => $this->eventId]));
    }

    /**
     * @param array<string, int> $minutes what each person worked of one shift, 0 for never clocked in
     *
     * @return array{string, string} the shift and its first person
     */
    private function staffed(array $minutes): array
    {
        $shifts = $this->sent('POST', '/staff/shifts', ['job' => $this->jobId(), 'startsAt' => '2030-11-14T18:00', 'endsAt' => '2030-11-14T23:00', 'needed' => 5], 201);
        $connection = self::service(Connection::class);
        $shift = Type\string()->coerce($connection->fetchOne('SELECT s.id FROM staff_shifts s JOIN staff_jobs j ON j.id = s.job_id WHERE j.event_id = :id', ['id' => $this->eventId]));
        self::assertNotSame([], $shifts);
        $people = [];

        foreach ($minutes as $name => $worked) {
            $this->sent('POST', '/staff', ['fullName' => $name, 'job' => $this->jobId()], 201);
            $person = Type\string()->coerce($connection->fetchOne('SELECT id FROM staff_members WHERE event_id = :id AND full_name = :name', ['id' => $this->eventId, 'name' => $name]));
            $this->sent('PUT', '/staff/shifts/' . $shift . '/people/' . $person);
            $people[] = $person;

            if (0 < $worked) {
                $connection->executeStatement(
                    'INSERT INTO shift_attendances (id, shift_id, person_id, staff_member_id, clocked_in_at, clocked_out_at) SELECT gen_random_uuid(), id, :person, :person, starts_at, starts_at + make_interval(mins => :minutes) FROM staff_shifts WHERE id = :shift',
                    ['person' => $person, 'minutes' => $worked, 'shift' => $shift],
                );
            }
        }

        $this->sent('PUT', '/budget/staff-rates/jobs/' . $this->jobId(), ['kind' => 'hourly', 'amount' => '10', 'currency' => 'NGN']);

        return [$shift, $people[0]];
    }

    private function jobId(): string
    {
        return Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT id FROM staff_jobs WHERE event_id = :id ORDER BY position, id LIMIT 1', ['id' => $this->eventId]));
    }

    /** @param array<string, mixed> $line */
    private function line(array $line): string
    {
        $this->sent('POST', '/budget/lines', $line, 201);

        return Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT id FROM budget_lines WHERE event_id = :id AND label = :label', ['id' => $this->eventId, 'label' => $line['label']]));
    }

    /** The week's notice, then the run it announced. */
    private function erased(): void
    {
        self::service(GuestDataRetentions::class)->runDue();
        self::mockTime(new DateTimeImmutable(self::RUN_AT));
        self::assertSame(1, self::service(GuestDataRetentions::class)->runDue());
        self::em()->clear();
    }

    private function rows(string $from, string $shift): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM ' . $from, ['id' => $this->eventId, ...'' === $shift || !Str\contains($from, ':shift') ? [] : ['shift' => $shift]]));
    }

    /** @return array<string, mixed> */
    private function get(string $tail): array
    {
        return $this->sent('GET', $tail);
    }

    /** @return array<string, mixed> */
    private function sent(string $method, string $tail, mixed $body = null, int $status = 200): array
    {
        $answer = $this->as($this->owner, $method, '/api/events/' . $this->eventId . $tail, $body);
        self::assertSame($status, $this->statusCode(), $method . ' ' . $tail . ' ' . Json\encode($answer));

        return $answer;
    }

    private function refused(string $method, string $tail, mixed $body): void
    {
        $this->sent($method, $tail, $body, 409);
        self::assertSame(ErrorCode::StaffingErased->value, $this->code(), $method . ' ' . $tail);
    }
}
