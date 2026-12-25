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
use App\Entity\EventPerson;
use App\Entity\GuestDataRetention;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\OrganisationExport;
use App\Entity\PhoneSignIn;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\Permission;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Traits\RunsGuestDataRetention;
use App\Tests\Traits\UnpacksArchives;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use stdClass;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The fixed retention run erases who worked an event, their hours and their pay with its guests, and keeps the plan (sc-206777). */
final class StaffingErasureTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use RunsGuestDataRetention;
    use UnpacksArchives;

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
    public function aMixedNoticeNamesWhatEachEventLosesAndSendsEachReaderToTheExportTheyCanUse(): void
    {
        $admin = $this->member('bisi@lumen.pt', SeededRole::Admin, 'Europe/Lisbon');
        $this->staffed(['Kunle Ajayi' => 240]);
        $this->ended('Guests alone', '2025-10-23T13:20:00+00:00');
        $this->onAnEventWithNoGuests('Staff alone', fn (): string => $this->item('First dance', 'Ifeoma Nduka', 'DJ'));
        self::service(GuestDataRetentions::class)->runDue();

        $notices = Dict\from_entries(Vec\map($this->notices(), static fn (array $notice): array => [$notice['address'], $notice]));
        self::assertCount(2, $notices);

        foreach ($notices as $address => ['subject' => $subject, 'body' => $body]) {
            self::assertStringContainsString('Guest and staff data deletion', $subject, $address);
            self::assertMatchesRegularExpression("/· Adunni & Femi's wedding, ended [^·\\n]+ · Guest and staff data$/mu", $body, $address);
            self::assertMatchesRegularExpression('/· Guests alone, ended [^·\n]+ · Guest data$/mu', $body, $address);
            self::assertMatchesRegularExpression('/· Staff alone, ended [^·\n]+ · Staff data$/mu', $body, $address);

            foreach (['whatMixed', 'whatStaff', 'export'] as $line) {
                self::assertStringContainsString($this->noticeLine($line), $body, $address . ' ' . $line);
            }
        }

        $toOwner = $notices['ada@lumen.pt']['body'];
        $toAdmin = $notices[$admin->getPrimaryEmailAddress()?->getAddress() ?? '']['body'];
        self::assertStringContainsString('data-and-control/export', $toOwner);
        self::assertStringNotContainsString('ask an owner of Lumen', $toOwner);
        self::assertStringContainsString('ask an owner of Lumen', $toAdmin);
        self::assertStringNotContainsString('data-and-control/export', $toAdmin, 'an admin is refused that page');
    }

    #[Test]
    public function aGuestOnlyNoticeSaysNothingOfStaff(): void
    {
        self::service(GuestDataRetentions::class)->runDue();

        $notice = $this->notices()[0] ?? self::fail('no notice');
        self::assertStringContainsString('Guest data will be erased', $notice['subject']);
        self::assertStringContainsString($this->noticeLine('what'), $notice['body']);
        self::assertStringNotContainsStringIgnoringCase('staff', $notice['subject'] . $notice['body']);
    }

    #[Test]
    public function anArchiveHoldsWhatPeopleRemovedFromTheRosterWerePaidUntilTheRunAndNothingOfStaffAfter(): void
    {
        [$shift] = $this->staffed(['Kunle Ajayi' => 240, 'Sade Lawal' => 180, 'Tolu Bello' => 60]);
        $kunle = $this->removedWithPay('Kunle Ajayi', ['kind' => 'hourly', 'amount' => '15', 'currency' => 'NGN']);
        $sade = $this->removedWithPay('Sade Lawal', ['kind' => 'flat', 'amount' => '120.50', 'currency' => 'NGN']);
        $this->corrected($kunle, 'Folake Adeyemi', 'Julien Moreau');
        $this->item('First dance', 'Ifeoma Nduka', 'DJ');
        $staffLine = $this->line(['label' => 'Staff', 'category' => 'staffing', 'basis' => 'per_staff_hour']);
        $payer = $this->payer('Mr and Mrs Obi');
        $rest = $this->payer('Aunt Funmi');
        $this->sent('PUT', '/budget/payers/splits', ['lineIds' => [$staffLine], 'split' => ['mode' => 'fixed', 'amounts' => [['payerId' => $payer, 'amount' => '33.33']], 'restId' => $rest], 'currency' => 'NGN']);

        $before = $this->archive();
        $removed = ['removed_name', 'removed_pay', 'removed_amount_minor', 'removed_amount_currency', 'in_corrected_by', 'out_corrected_by'];
        $expected = [
            $kunle => ['Kunle Ajayi', 'hourly', 1500, 'NGN', 'Folake Adeyemi', 'Julien Moreau'],
            $sade => ['Sade Lawal', 'flat', 12050, 'NGN', null, null],
        ];

        foreach ($expected as $person => $values) {
            self::assertSame([$values], $this->columns($before['json']['staff_attendance'], $removed, 'staff_id', $person));
            self::assertSame([Vec\map($values, static fn (string|int|null $value): string => (string) $value)], $this->columns($before['csv']['staff_attendance'], $removed, 'staff_id', $person));
        }

        $split = ['split', 'value', 'value_currency'];
        self::assertSame([['fixed', 3333, 'NGN']], $this->columns($before['json']['cost_payers'], $split, 'payer_id', $payer));
        self::assertSame([['Ifeoma Nduka', 'DJ']], $this->columns($before['json']['run_of_show'], ['owner_name', 'owner_role']));

        $this->erased();
        $after = $this->archive();

        foreach (['staff', 'staff_shift_people', 'staff_attendance', 'staff_rates'] as $table) {
            self::assertSame([[], []], [$after['json'][$table], $after['csv'][$table]], $table);
        }

        self::assertSame([$shift], Vec\map($after['json']['staff_shifts'], static fn (array $row): mixed => $row['id']), 'the shift stays');
        self::assertSame([['2026-10-24T13:20:00Z', 480]], $this->columns($after['json']['events'], ['staffing_erased_at', 'kept_worked_minutes']));
        self::assertSame([['2026-10-24T13:20:00Z', '480']], $this->columns($after['csv']['events'], ['staffing_erased_at', 'kept_worked_minutes']));
        self::assertSame([[null, 'DJ']], $this->columns($after['json']['run_of_show'], ['owner_name', 'owner_role']));
        self::assertSame([['', 'DJ']], $this->columns($after['csv']['run_of_show'], ['owner_name', 'owner_role']));
        self::assertSame([[null, null, null]], $this->columns($after['json']['cost_payers'], $split));
        self::assertSame([['', '', '']], $this->columns($after['csv']['cost_payers'], $split));

        foreach (['Kunle Ajayi', 'Sade Lawal', 'Tolu Bello', 'Ifeoma Nduka', 'Folake Adeyemi', 'Julien Moreau'] as $name) {
            self::assertStringNotContainsString($name, Json\encode($after), $name);
        }
    }

    #[Test]
    public function aPersonRemovedFromTheRosterIsEnoughToPutAnEventInTheRunAndLosesTheirNamePayAndCorrections(): void
    {
        $this->withoutGuests();
        $this->staffed(['Kunle Ajayi' => 240]);
        $kunle = $this->removedWithPay('Kunle Ajayi', ['kind' => 'flat', 'amount' => '120', 'currency' => 'NGN']);
        $this->corrected($kunle, 'Folake Adeyemi', 'Julien Moreau');
        $this->sent('DELETE', '/budget/staff-rates/jobs/' . $this->jobId());
        $held = 'SELECT removed_name, removed_pay, removed_amount_minor, in_corrected_by, out_corrected_by FROM shift_attendances WHERE person_id = :id';
        self::assertSame([['Kunle Ajayi', 'flat', 12000, 'Folake Adeyemi', 'Julien Moreau']], self::service(Connection::class)->fetchAllNumeric($held, ['id' => $kunle]));
        self::assertSame([0, 0], [$this->rows('staff_members WHERE event_id = :id', ''), $this->rows('staff_rates WHERE event_id = :id', '')], 'nothing else puts it in the run');

        $this->erased();

        self::assertSame([], self::service(Connection::class)->fetchAllNumeric($held, ['id' => $kunle]));
        self::assertTrue($this->get('/staff/hours')['erased']);
    }

    /** @param list<string> $gone what of their coming in was lost before the run, so that the rest alone puts the event in it */
    #[Test]
    #[DataProvider('comingInByADoorCode')]
    public function whoCameInByADoorCodeIsErasedWithTheirAccessAndTheNameTheyGave(array $gone): void
    {
        $this->withoutGuests();
        $code = $this->doorCode();
        $tolu = $this->account('tolu@example.com', 'Africa/Lagos');
        $this->endedAt(null);
        $this->as($tolu, 'POST', '/api/door-codes/K7QM2XRP/redeem', new stdClass());
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->endedAt('2025-10-24 13:20:00');
        self::em()->persist(PhoneSignIn::throughDoorCode(Str\repeat('a', 64), self::em()->find(DoorCode::class, $code) ?? self::fail('gone'), '+2348031110001', 'NG', 'Tolu Bello', 'en', new DateTimeImmutable(self::NOW)));
        self::em()->flush();
        self::assertSame([1, 1, 1], $this->cameIn());

        foreach ($gone as $table) {
            self::service(Connection::class)->executeStatement('DELETE FROM ' . $table . ' WHERE door_code_id = :code', ['code' => $code->toRfc4122()]);
        }

        $this->erased();

        self::assertSame([0, 0, 0], $this->cameIn());
        self::assertSame([], self::service(Connection::class)->fetchAllNumeric('SELECT id FROM event_people WHERE event_id = :id AND user_id = :user', ['id' => $this->eventId, 'user' => $tolu->getId()->toRfc4122()]), 'their access goes, not only its link to the code');
    }

    /** @return iterable<string, array{list<string>}> */
    public static function comingInByADoorCode(): iterable
    {
        yield 'as they came in' => [[]];
        yield 'the name they gave is all that is left' => [['event_people']];
        yield 'their access is all that is left' => [['door_code_redemptions']];
    }

    #[Test]
    public function aMemberWhoCameInByADoorCodeStaysOnTheEventWithNoLinkToIt(): void
    {
        $member = $this->member('bisi@lumen.pt', SeededRole::Member, 'Europe/Lisbon');
        $code = $this->doorCode();
        $membership = self::em()->getRepository(Membership::class)->findOneBy(['user' => $member->getId()]) ?? self::fail('no membership');
        $person = new EventPerson(self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('gone'), $membership, EventRole::CanView, null);
        $person->setDoorCode(self::em()->find(DoorCode::class, $code));
        self::em()->persist($person);
        self::em()->flush();

        $this->erased();

        self::assertSame([[null]], self::service(Connection::class)->fetchAllNumeric('SELECT door_code_id FROM event_people WHERE event_id = :id AND membership_id = :member', ['id' => $this->eventId, 'member' => $membership->getId()->toRfc4122()]));
    }

    #[Test]
    public function staffTimeIsNeverAddedToAnErasedEventThatHasNoneAndOtherCostsStillAre(): void
    {
        $this->staffed(['Kunle Ajayi' => 240]);
        $this->erased();
        $staff = ['label' => 'Staff', 'category' => 'staffing', 'basis' => 'per_staff_hour'];

        $this->refused('POST', '/budget/lines', $staff);
        self::assertSame(0, $this->rows('budget_lines WHERE event_id = :id', ''));

        $flowers = $this->line(['label' => 'Flowers', 'category' => 'flowers', 'basis' => 'fixed', 'amount' => '500', 'currency' => 'NGN']);
        $this->refused('PUT', '/budget/lines/' . $flowers, $staff);
        self::assertSame(1, $this->rows("budget_lines WHERE event_id = :id AND basis = 'fixed'", ''));
    }

    #[Test]
    public function aStaffLineRemovedBeforeTheErasureIsNotPutBackAfterIt(): void
    {
        $this->staffed(['Kunle Ajayi' => 240]);
        $staffLine = $this->line(['label' => 'Staff', 'category' => 'staffing', 'basis' => 'per_staff_hour']);
        $flowers = $this->line(['label' => 'Flowers', 'category' => 'flowers', 'basis' => 'fixed', 'amount' => '500', 'currency' => 'NGN']);

        foreach ([$staffLine, $flowers] as $line) {
            $this->sent('DELETE', '/budget/lines/' . $line, null, 204);
        }

        $this->erased();

        $this->refused('DELETE', '/budget/lines/' . $staffLine . '/removal', null);
        self::assertSame(0, $this->rows('budget_lines WHERE event_id = :id AND removed_at IS NULL', ''));
        $this->sent('DELETE', '/budget/lines/' . $flowers . '/removal');
        self::assertSame(1, $this->rows('budget_lines WHERE event_id = :id AND removed_at IS NULL', ''));
    }

    #[Test]
    public function thePayIsLeftOutOfTheBudgetAndNeverReadsAsNothing(): void
    {
        $this->staffed(['Kunle Ajayi' => 240, 'Sade Lawal' => 180]);
        $staffLine = $this->line(['label' => 'Staff', 'category' => 'staffing', 'basis' => 'per_staff_hour']);
        $flowers = $this->line(['label' => 'Flowers', 'category' => 'flowers', 'basis' => 'fixed', 'amount' => '500', 'currency' => 'NGN']);
        $payer = $this->payer('Mr and Mrs Obi');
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
        $payer = $this->payer('Mr and Mrs Obi');
        $rest = $this->payer('Aunt Funmi');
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
        $this->doorCode();
        $this->erased();

        $this->as($this->owner, 'POST', '/api/door-codes/K7QM2XRP/redeem', []);

        self::assertSame([409, ErrorCode::StaffingErased->value], [$this->statusCode(), $this->code()]);
        self::assertSame(0, $this->rows('event_people WHERE event_id = :id AND door_code_id IS NOT NULL', ''));
    }

    /** What the notice's own line says, in the English its reader has. */
    private function noticeLine(string $line): string
    {
        return self::service(TranslatorInterface::class)->trans('retentionNotice.' . $line, [], 'emails', 'en');
    }

    private function withoutGuests(): void
    {
        self::service(Connection::class)->executeStatement('DELETE FROM guests WHERE event_id = :id', ['id' => $this->eventId]);
    }

    /** @param callable(): mixed $fill */
    private function onAnEventWithNoGuests(string $name, callable $fill): void
    {
        $before = $this->eventId;
        $this->eventId = $this->ended($name, '2025-10-22T13:20:00+00:00');
        $this->withoutGuests();
        $fill();
        $this->eventId = $before;
    }

    /** Null while it is on: a door code opens nothing once the event has ended. */
    private function endedAt(?string $at): void
    {
        self::service(Connection::class)->executeStatement('UPDATE events SET ended_at = :at WHERE id = :id', ['at' => $at, 'id' => $this->eventId]);
        self::em()->clear();
    }

    private function doorCode(): Uuid
    {
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('gone');
        $event = self::em()->find(Event::class, Uuid::fromString($this->eventId)) ?? self::fail('gone');
        $code = new DoorCode($event, 'K7QM2XRP', EventRole::CanView, null, 40, new DateTimeImmutable('2031-01-01T00:00:00+00:00'), $owner);
        self::em()->persist($code);
        self::em()->flush();

        return $code->getId();
    }

    /** @return list<int> the redemptions, the access and the sign-ins the event's door codes gave */
    private function cameIn(): array
    {
        return Vec\map(
            ['door_code_redemptions', 'event_people', 'phone_sign_ins'],
            fn (string $table): int => $this->rows($table . ' WHERE door_code_id IN (SELECT id FROM door_codes WHERE event_id = :id)', ''),
        );
    }

    /**
     * @param array<string, string> $rate
     *
     * @return string who they were on the roster
     */
    private function removedWithPay(string $name, array $rate): string
    {
        $person = Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT id FROM staff_members WHERE event_id = :id AND full_name = :name', ['id' => $this->eventId, 'name' => $name]));
        $this->sent('PUT', '/budget/staff-rates/people/' . $person, $rate);
        $this->sent('DELETE', '/staff/' . $person, null, 204);

        return $person;
    }

    private function corrected(string $person, string $inBy, string $outBy): void
    {
        self::service(Connection::class)->executeStatement(
            'UPDATE shift_attendances SET corrected_in_at = clocked_in_at, in_corrected_by = :inBy, corrected_out_at = clocked_out_at, out_corrected_by = :outBy WHERE person_id = :person',
            ['inBy' => $inBy, 'outBy' => $outBy, 'person' => $person],
        );
    }

    private function payer(string $name): string
    {
        return Type\shape(['id' => Type\string()], true)->coerce($this->sent('POST', '/budget/payers', ['name' => $name], 201)['payer'] ?? null)['id'];
    }

    /** @return array{json: array<string, list<array<string, mixed>>>, csv: array<string, list<array<string, string>>>} a new archive's staffing tables, from both its files */
    private function archive(): array
    {
        $exports = '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/export';
        $this->as($this->owner, 'POST', $exports);
        self::assertSame(202, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();
        $export = self::em()->getRepository(OrganisationExport::class)->findOneBy([], ['askedAt' => 'DESC', 'id' => 'DESC']) ?? self::fail('no export');
        $this->client->request('POST', $exports . '/' . $export->getId()->toRfc4122() . '/download', server: ['HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create(self::em()->find(User::class, $this->owner->getId()) ?? self::fail('gone'))]);
        self::assertSame(200, $this->statusCode());
        $files = $this->unpacked($this->client->getInternalResponse()->getContent());
        $tables = ['events', 'run_of_show', 'staff', 'staff_shifts', 'staff_shift_people', 'staff_attendance', 'staff_rates', 'cost_payers'];
        $json = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($files['archive.json']));

        return [
            'json' => Dict\from_keys($tables, static fn (string $table): array => Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($json[$table])),
            'csv' => Dict\from_keys($tables, static function (string $table) use ($files): array {
                $rows = Vec\map(Str\split(Str\trim(Str\strip_prefix($files[$table . '.csv'], "\u{FEFF}")), "\r\n"), static fn (string $line): array => Type\vec(Type\string())->coerce(\str_getcsv($line, escape: '')));

                return Vec\map(Vec\slice($rows, 1), static fn (array $row): array => Dict\associate($rows[0], $row));
            }),
        ];
    }

    /**
     * @param list<array<string, mixed>> $rows
     * @param list<string>               $columns
     *
     * @return list<list<mixed>>
     */
    private function columns(array $rows, array $columns, ?string $where = null, ?string $is = null): array
    {
        return Vec\map(
            Vec\filter($rows, static fn (array $row): bool => null === $where || $is === $row[$where]),
            static fn (array $row): array => Vec\map($columns, static fn (string $column): mixed => $row[$column]),
        );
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
