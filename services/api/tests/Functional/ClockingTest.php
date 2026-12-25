<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Audit\Auditor;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Staff\Absence\ShiftAbsences;
use App\Domain\Staff\Attendance\Clocking;
use App\Domain\Staff\Attendance\ClockWindow;
use App\Domain\Staff\StaffRosterPublisher;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Entity\PhoneNumber;
use App\Entity\ShiftAttendance;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\ClockPhase;
use App\Enum\ErrorCode;
use App\Enum\RealtimeTopic;
use App\Http\Exception\ApiException;
use App\Repository\ShiftAttendanceRepository;
use App\Repository\StaffShiftRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\ReadsSentPhoneCodes;
use ArrayObject;
use DateTimeImmutable;
use Doctrine\DBAL\LockMode;
use Doctrine\ORM\Decorator\EntityManagerDecorator;
use Doctrine\ORM\EntityManagerInterface;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Psr\Clock\ClockInterface;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Mercure\Update;
use Symfony\Contracts\Translation\TranslatorInterface;

/** Clocking in and out (sc-234): Grace's shift is 17:00 to 01:00 in Lagos (16:00Z to 00:00Z), so her link runs until 03:00 (02:00Z). */
final class ClockingTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use ReadsSentPhoneCodes;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string NUMBER = '+2348031110009';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    private string $jobId;

    private string $grace;

    private ?string $token = null;

    private bool $onAShift = false;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-06T14:30:00Z'));
        $this->owner = $this->account('owner@ire.events', 'Ifeoma Nduka');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent();
        $this->jobId = $this->newJob('Waiter');
        $this->grace = $this->person('Grace Okon', '0803 111 0009');
    }

    #[Test]
    public function clockingInOpensAnHourBeforeTheStartAndClosesAtTheScheduledEnd(): void
    {
        $user = $this->signedIn();
        self::mockTime(new DateTimeImmutable('2027-03-06T14:59:00Z'));
        self::assertSame('before', $this->card($user)['phase']);
        $this->clock($user, 'in');
        self::assertSame(409, $this->statusCode(), 'a minute before the window');

        self::mockTime(new DateTimeImmutable('2027-03-07T00:00:00Z'));
        self::assertSame('closed', $this->card($user)['phase']);
        $this->clock($user, 'in');
        self::assertSame(409, $this->statusCode(), 'at the scheduled end');

        self::mockTime(new DateTimeImmutable('2027-03-06T15:00:00Z'));
        self::service(RecordingHub::class)->published = [];
        $clocked = $this->clock($user, 'in');
        self::assertSame(200, $this->statusCode(), Json\encode($clocked));
        self::assertSame('recorded', $clocked['outcome']);
        self::assertSame(['phase' => 'on', 'opensAt' => '2027-03-06T16:00:00+01:00', 'closesAt' => '2027-03-07T01:00:00+01:00', 'clockedInAt' => '2027-03-06T16:00:00+01:00', 'clockedOutAt' => null, 'outUntil' => '2027-03-07T07:00:00+01:00', 'workedMinutes' => null], $clocked['clock']);
        self::assertSame(1, $this->whosHereSignals(), 'Who\'s here reads again on a clock-in');

        $this->clock($user, 'in');
        self::assertSame(1, $this->whosHereSignals(), 'a second clock-in changes nothing, so signals nothing');
        $this->clock($user, 'out');
        self::assertSame(2, $this->whosHereSignals(), 'and again on a clock-out');
    }

    /** A save that moves the shifts holds the event's lock, so a clock-in that waited on it is judged by the shift it left (sc-100276). */
    #[Test]
    public function aClockInLocksTheEventBeforeTheEntryAndReadsTheShiftAgain(): void
    {
        $user = $this->signedIn();
        self::mockTime(new DateTimeImmutable('2027-03-06T15:00:00Z'));
        $entry = $this->entry($this->grace);
        $clocking = self::service(Clocking::class);
        self::assertSame(ClockPhase::Ready, ClockWindow::phase($clocking->cardOf($entry)['shift'] ?? self::fail('no shift'), null, new DateTimeImmutable('2027-03-06T15:00:00Z')));
        self::em()->getConnection()->executeStatement("UPDATE staff_shifts SET starts_at = starts_at + INTERVAL '1 day', ends_at = ends_at + INTERVAL '1 day'");
        $locked = new ArrayObject();
        $em = new class(self::em(), $locked) extends EntityManagerDecorator {
            /** @param ArrayObject<int, class-string> $locked */
            public function __construct(EntityManagerInterface $wrapped, private readonly ArrayObject $locked)
            {
                parent::__construct($wrapped);
            }

            public function refresh(object $object, LockMode|int|null $lockMode = null): void
            {
                if (LockMode::PESSIMISTIC_WRITE === $lockMode) {
                    $this->locked->append($object instanceof Event ? Event::class : $object::class);
                }

                parent::refresh($object, $lockMode);
            }
        };
        $held = new Clocking($em, self::service(StaffShiftRepository::class), self::service(ShiftAttendanceRepository::class), self::service(Auditor::class), self::service(TranslatorInterface::class), self::service(ClockInterface::class), self::service(StaffRosterPublisher::class), self::service(ShiftAbsences::class));

        try {
            $held->clockIn($entry, $user);
            self::fail('clocked in to the shift as it stood before the move');
        } catch (ApiException $refused) {
            self::assertSame(ErrorCode::Conflict, $refused->errorCode);
        }

        self::assertSame([Event::class, StaffMember::class], $locked->getArrayCopy());
    }

    #[Test]
    public function aSecondClockInChangesNothingAndTheTimeIsTheServersWhenItArrives(): void
    {
        $user = $this->signedIn();
        self::mockTime(new DateTimeImmutable('2027-03-06T15:58:00Z'));
        $this->clock($user, 'in');
        self::mockTime(new DateTimeImmutable('2027-03-06T16:20:00Z'));
        $again = $this->clock($user, 'in');

        self::assertSame(200, $this->statusCode());
        self::assertSame('already', $again['outcome']);
        self::assertSame('2027-03-06T16:58:00+01:00', Type\shape(['clockedInAt' => Type\string()], true)->coerce($again['clock'])['clockedInAt']);
    }

    #[Test]
    public function onBackToBackShiftsAClockOutBeforeTheFirstEndsLetsTheNextBeClockedInTo(): void
    {
        $this->onShift($this->grace, '2027-03-06T18:00', '2027-03-06T23:00');
        $this->onShift($this->grace, '2027-03-06T23:30', '2027-03-07T03:00');
        $user = $this->signedIn();
        self::mockTime(new DateTimeImmutable('2027-03-06T17:02:00Z'));
        $this->clock($user, 'in');
        self::mockTime(new DateTimeImmutable('2027-03-06T21:45:00Z'));
        self::assertSame('recorded', $this->clock($user, 'out')['outcome']);

        self::mockTime(new DateTimeImmutable('2027-03-06T21:50:00Z'));
        self::assertSame('ready', $this->card($user)['phase'], 'the second shift, not the first one clocked out of');
        $second = $this->clock($user, 'in');
        self::assertSame('recorded', $second['outcome'], Json\encode($second));
        $card = Type\shape(['phase' => Type\string(), 'clockedInAt' => Type\string()], true)->coerce($second['clock']);
        self::assertSame(['on', '2027-03-06T22:50:00+01:00'], [$card['phase'], $card['clockedInAt']]);
    }

    #[Test]
    public function clockingOutWithoutClockingInIsRefusedAndASecondClockOutChangesNothing(): void
    {
        $user = $this->signedIn();
        self::mockTime(new DateTimeImmutable('2027-03-06T16:30:00Z'));
        $this->clock($user, 'out');
        self::assertSame(409, $this->statusCode());

        $this->clock($user, 'in');
        self::mockTime(new DateTimeImmutable('2027-03-07T00:42:00Z'));
        self::assertSame('recorded', $this->clock($user, 'out')['outcome']);
        self::mockTime(new DateTimeImmutable('2027-03-07T00:50:00Z'));
        $again = $this->clock($user, 'out');
        self::assertSame('already', $again['outcome']);
        $card = Type\shape(['phase' => Type\string(), 'clockedOutAt' => Type\string(), 'workedMinutes' => Type\int()], true)->coerce($again['clock']);
        self::assertSame(['off', '2027-03-07T01:42:00+01:00', 492], [$card['phase'], $card['clockedOutAt'], $card['workedMinutes']]);
    }

    #[Test]
    public function pastTheirAccessAPersonStillClockedInReachesTheClockCardAloneAndClocksOut(): void
    {
        $user = $this->signedIn();
        self::mockTime(new DateTimeImmutable('2027-03-06T15:58:00Z'));
        $this->clock($user, 'in');
        self::mockTime(new DateTimeImmutable('2027-03-07T03:05:00Z'));

        $night = $this->as($user, 'POST', '/api/staff-links/night', ['token' => $this->link($this->grace, fresh: false)]);
        self::assertSame(200, $this->statusCode(), Json\encode($night));
        self::assertTrue($night['pastAccess']);
        self::assertSame(['Owambe', '2027-03-07T07:00:00+01:00'], [Type\shape(['name' => Type\string()], true)->coerce($night['event'])['name'], $night['endsAt']]);
        self::assertSame([null, null, null, [], null, [], null], [$night['station'], $night['job'], $night['shift'], $night['later'], $night['lead'], $night['timing'], $night['tables']]);
        self::assertTrue($this->as($user, 'GET', '/api/events/' . $this->eventId . '/my-night')['pastAccess'] ?? null, 'in the app too');

        $this->as($user, 'GET', '/api/events/' . $this->eventId . '/staff');
        self::assertContains($this->statusCode(), [403, 404], 'nothing but the clock card');
        $look = $this->as($user, 'POST', '/api/staff-links/look', ['token' => $this->link($this->grace, fresh: false)]);
        self::assertSame(['open', true, null], [$look['state'], $look['pastAccess'], $look['job']]);

        self::mockTime(new DateTimeImmutable('2027-03-07T03:12:00Z'));
        $out = $this->clock($user, 'out');
        self::assertSame(200, $this->statusCode(), Json\encode($out));
        self::assertSame('2027-03-07T04:12:00+01:00', Type\shape(['clockedOutAt' => Type\string()], true)->coerce($out['clock'])['clockedOutAt']);

        $this->as($user, 'POST', '/api/staff-links/night', ['token' => $this->link($this->grace, fresh: false)]);
        self::assertSame(404, $this->statusCode(), 'once clocked out, the link has ended');
    }

    #[Test]
    public function aClockOutAfterTheEventFinishedEarlyIsStillTaken(): void
    {
        $user = $this->signedIn();
        self::mockTime(new DateTimeImmutable('2027-03-06T15:58:00Z'));
        $this->clock($user, 'in');
        $this->event()->end(new DateTimeImmutable('2027-03-06T22:00:00Z'));
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2027-03-06T23:30:00Z'));

        self::assertTrue($this->as($user, 'POST', '/api/staff-links/night', ['token' => $this->link($this->grace, fresh: false)])['pastAccess'] ?? null);
        self::assertSame('recorded', $this->clock($user, 'out')['outcome'] ?? null);
    }

    #[Test]
    public function theClockCardIsGoneSixHoursAfterTheScheduledEnd(): void
    {
        $user = $this->signedIn();
        self::mockTime(new DateTimeImmutable('2027-03-06T15:58:00Z'));
        $this->clock($user, 'in');
        self::mockTime(new DateTimeImmutable('2027-03-07T06:00:00Z'));

        $this->as($user, 'POST', '/api/staff-links/night', ['token' => $this->link($this->grace, fresh: false)]);
        self::assertSame(404, $this->statusCode());
        $this->clock($user, 'out');
        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function onALongShiftTheClockCardIsGone24HoursAfterTheClockIn(): void
    {
        $this->onShift($this->grace, '2027-03-06T08:00', '2027-03-07T07:00');
        $this->event()->setTimes($this->event()->getStartsAt(), new DateTimeImmutable('2027-03-07T09:00:00+01:00'));
        self::em()->flush();
        $user = $this->signedIn();
        self::mockTime(new DateTimeImmutable('2027-03-06T06:30:00Z'));
        $clocked = $this->clock($user, 'in');
        self::assertSame('2027-03-07T07:30:00+01:00', Type\shape(['outUntil' => Type\string()], true)->coerce($clocked['clock'])['outUntil']);

        self::mockTime(new DateTimeImmutable('2027-03-07T06:31:00Z'));
        self::assertNull($this->as($user, 'POST', '/api/staff-links/night', ['token' => $this->link($this->grace, fresh: false)])['clock'] ?? null);
        $this->clock($user, 'out');
        self::assertSame(409, $this->statusCode(), 'still inside the link, past the clock-out');
    }

    #[Test]
    public function hoursWorkedShowARealLateClockOutAMissingClockOutAndAMissingClockInWithTheirMarks(): void
    {
        $user = $this->signedIn();
        $kunle = $this->person('Kunle Bello', '0803 111 0011');
        $emeka = $this->person('Emeka Obi', '0803 111 0012');
        $this->onShift($kunle, '2027-03-06T17:00', '2027-03-07T01:00');
        $this->onShift($emeka, '2027-03-06T17:00', '2027-03-07T01:00');
        self::mockTime(new DateTimeImmutable('2027-03-06T15:52:00Z'));
        $this->clock($user, 'in');
        $this->attend($kunle, '2027-03-06T16:04:00Z', null);
        self::mockTime(new DateTimeImmutable('2027-03-07T02:12:00Z'));
        $this->clock($user, 'out');
        self::mockTime(new DateTimeImmutable('2027-03-07T09:00:00Z'));

        $hours = $this->as($this->owner, 'GET', $this->path('hours'));
        self::assertSame(200, $this->statusCode(), Json\encode($hours));
        $rows = $this->rows($hours);
        self::assertSame([620, 0, null], [$rows['Grace Okon']['workedMinutes'], $rows['Grace Okon']['assumedMinutes'], $rows['Grace Okon']['mark']]);
        self::assertSame([476, 476, 'not_clocked_out'], [$rows['Kunle Bello']['workedMinutes'], $rows['Kunle Bello']['assumedMinutes'], $rows['Kunle Bello']['mark']]);
        self::assertSame([0, 'no_attendance'], [$rows['Emeka Obi']['workedMinutes'], $rows['Emeka Obi']['mark']]);
        self::assertSame(['workedMinutes' => 1096, 'scheduledMinutes' => 1440, 'assumedMinutes' => 476, 'noAttendance' => 1, 'clockedIn' => 2, 'total' => 3], $hours['summary']);
        self::assertFalse($hours['live']);
        self::assertTrue($hours['canCorrect']);
    }

    #[Test]
    public function aMissingClockInEnteredAsACorrectionClearsItsMarkAndIsKeptBesideNoRecord(): void
    {
        $emeka = $this->person('Emeka Obi', '0803 111 0012');
        $this->onShift($emeka, '2027-03-06T17:00', '2027-03-07T01:00');
        self::mockTime(new DateTimeImmutable('2027-03-07T01:10:00Z'));
        $shift = $this->shiftOf($emeka);

        $hours = $this->as($this->owner, 'PUT', $this->path('hours/' . $shift . '/' . $emeka), ['clockedInAt' => '2027-03-06T17:05', 'clockedOutAt' => '2027-03-07T01:15']);
        self::assertSame(200, $this->statusCode(), Json\encode($hours));
        $row = $this->rows($hours)['Emeka Obi'];
        self::assertNull($row['mark']);
        self::assertSame([490, null, null], [$row['workedMinutes'], $row['recordedInAt'], $row['recordedOutAt']]);
        self::assertSame([
            ['field' => 'in', 'was' => null, 'by' => 'Ifeoma Nduka', 'at' => '2027-03-07T02:10:00+01:00'],
            ['field' => 'out', 'was' => null, 'by' => 'Ifeoma Nduka', 'at' => '2027-03-07T02:10:00+01:00'],
        ], $row['corrections']);
    }

    #[Test]
    public function aCorrectionKeepsTheOriginalAndTheServerRefusesWhatTheFormRefuses(): void
    {
        $this->onShift($this->grace, '2027-03-06T17:00', '2027-03-07T01:00');
        $this->attend($this->grace, '2027-03-06T14:52:00Z', null);
        self::mockTime(new DateTimeImmutable('2027-03-07T08:00:00Z'));
        $path = $this->path('hours/' . $this->shiftOf($this->grace) . '/' . $this->grace);

        foreach ([
            [['clockedInAt' => '', 'clockedOutAt' => '2027-03-07T01:15'], 'clockedInAt', 'Enter the time they started.'],
            [['clockedInAt' => '2027-03-06T15:52', 'clockedOutAt' => null], 'clockedOutAt', 'Enter the time they finished.'],
            [['clockedInAt' => '2027-03-06T15:52', 'clockedOutAt' => '2027-03-06T01:15'], 'clockedOutAt', 'The end must be after the start.'],
            [['clockedInAt' => '2027-03-06T15:52', 'clockedOutAt' => '2027-03-08T01:15'], 'clockedOutAt', 'A shift cannot be longer than 24 hours. Check the dates.'],
        ] as [$body, $field, $message]) {
            $refused = $this->as($this->owner, 'PUT', $path, $body);
            self::assertSame(422, $this->statusCode(), Json\encode($refused));
            self::assertStringContainsString($message, Json\encode($refused), $field);
        }

        $row = $this->rows($this->as($this->owner, 'PUT', $path, ['clockedInAt' => '2027-03-06T15:52', 'clockedOutAt' => '2027-03-07T01:15']))['Grace Okon'];
        self::assertSame(['2027-03-06T15:52:00+01:00', '2027-03-07T01:15:00+01:00', '2027-03-06T15:52:00+01:00', null], [$row['clockedInAt'], $row['clockedOutAt'], $row['recordedInAt'], $row['recordedOutAt']]);
        self::assertSame([['field' => 'out', 'was' => null, 'by' => 'Ifeoma Nduka', 'at' => '2027-03-07T09:00:00+01:00']], $row['corrections']);

        $same = $this->rows($this->as($this->owner, 'PUT', $path, ['clockedInAt' => '2027-03-06T15:52', 'clockedOutAt' => '2027-03-07T01:15']))['Grace Okon'];
        self::assertSame($row, $same, 'a save that changes nothing writes nothing');
    }

    #[Test]
    public function thePersonThemselvesCannotCorrectTheirOwnTimes(): void
    {
        $this->onShift($this->grace, '2027-03-06T17:00', '2027-03-07T01:00');
        $entry = $this->entry($this->grace);
        $entry->linkAccount(self::em()->find(User::class, $this->owner->getId()));
        self::em()->flush();
        self::mockTime(new DateTimeImmutable('2027-03-07T08:00:00Z'));

        $this->as($this->owner, 'PUT', $this->path('hours/' . $this->shiftOf($this->grace) . '/' . $this->grace), ['clockedInAt' => '2027-03-06T15:52', 'clockedOutAt' => '2027-03-07T01:15']);
        self::assertSame(403, $this->statusCode());
    }

    #[Test]
    public function aGrantHolderAtTheirLinkCannotCorrectTimes(): void
    {
        $user = $this->signedIn();
        self::mockTime(new DateTimeImmutable('2027-03-06T20:00:00Z'));

        $this->as($user, 'PUT', $this->path('hours/' . $this->shiftOf($this->grace) . '/' . $this->grace), ['clockedInAt' => '2027-03-06T15:52', 'clockedOutAt' => '2027-03-07T01:15']);
        self::assertContains($this->statusCode(), [403, 404]);
    }

    #[Test]
    public function aGrantFromOutsideAtCanEditCannotCorrectTimes(): void
    {
        $this->onShift($this->grace, '2027-03-06T17:00', '2027-03-07T01:00');
        $bisi = $this->account('bisi@lagoslights.example', 'Bisi Adeyemi');
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/people', ['address' => 'bisi@lagoslights.example', 'role' => 'can_edit', 'jobLabel' => null]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        self::mockTime(new DateTimeImmutable('2027-03-06T20:00:00Z'));

        $hours = $this->as($bisi, 'GET', $this->path('hours'));
        self::assertSame(200, $this->statusCode(), Json\encode($hours));
        self::assertFalse($hours['canCorrect'] ?? null);

        $this->as($bisi, 'PUT', $this->path('hours/' . $this->shiftOf($this->grace) . '/' . $this->grace), ['clockedInAt' => '2027-03-06T15:52', 'clockedOutAt' => '2027-03-07T01:15']);
        self::assertSame(403, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([], self::em()->getRepository(ShiftAttendance::class)->findAll(), 'nothing was written');
    }

    #[Test]
    public function afterTheEventStaffRatesShowsTheWorkedCostBesideTheScheduledHeadline(): void
    {
        $user = $this->signedIn();
        $this->as($this->owner, 'PUT', '/api/events/' . $this->eventId . '/budget/staff-rates/jobs/' . $this->jobId, ['kind' => 'hourly', 'amount' => '1500', 'currency' => 'NGN']);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        self::mockTime(new DateTimeImmutable('2027-03-06T16:00:00Z'));
        $this->clock($user, 'in');
        self::mockTime(new DateTimeImmutable('2027-03-06T22:00:00Z'));
        $this->clock($user, 'out');
        $before = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/budget/staff-rates');
        self::assertNull($before['worked'], 'not before the event has ended');

        self::mockTime(new DateTimeImmutable('2027-03-07T03:00:00Z'));
        $rates = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/budget/staff-rates');
        self::assertSame(200, $this->statusCode(), Json\encode($rates));
        self::assertSame(['total' => '9000.00', 'minutes' => 360, 'scheduledMinutes' => 1440, 'assumedMinutes' => 0, 'noAttendance' => 0], $rates['worked']);
        self::assertSame('36000.00', Type\shape(['total' => Type\string()], true)->coerce($rates['headline'])['total'], 'the headline stays the scheduled cost');
    }

    #[Test]
    public function aPersonRemovedAfterClockingInKeepsTheirTimesUnderTheirNameAndIsCountedAsIfTheyHadStayed(): void
    {
        $kunle = $this->person('Kunle Bello', '0803 111 0011');
        $tunde = $this->person('Tunde Yusuf', '0803 111 0012');
        $this->onShift($this->grace, '2027-03-06T17:00', '2027-03-07T01:00');
        $this->onShift($kunle, '2027-03-06T17:00', '2027-03-07T01:00');
        $this->onShift($tunde, '2027-03-06T17:00', '2027-03-07T01:00');
        $shift = $this->shiftOf($this->grace);
        $this->as($this->owner, 'PUT', '/api/events/' . $this->eventId . '/budget/staff-rates/jobs/' . $this->jobId, ['kind' => 'hourly', 'amount' => '1500', 'currency' => 'NGN']);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'PUT', '/api/events/' . $this->eventId . '/budget/staff-rates/people/' . $this->grace, ['kind' => 'hourly', 'amount' => '3000', 'currency' => 'NGN']);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->attend($this->grace, '2027-03-06T16:04:00Z', null);
        $this->attend($kunle, '2027-03-06T16:00:00Z', '2027-03-07T00:00:00Z');
        self::mockTime(new DateTimeImmutable('2027-03-06T20:00:00Z'));

        $this->as($this->owner, 'DELETE', $this->path($this->grace));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();
        self::assertNull(self::em()->find(StaffMember::class, $this->grace), 'their entry, with its mobile number and email, is gone');
        $shifts = Type\vec(Type\shape(['id' => Type\string(), 'people' => Type\vec(Type\string())], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['shifts'] ?? null);
        self::assertEqualsCanonicalizing([$kunle, $tunde], (Iter\search($shifts, static fn (array $one): bool => $one['id'] === $shift) ?? self::fail('no shift'))['people'], 'their place opens');
        $this->person('Grace Okon', '0803 111 0009');

        self::mockTime(new DateTimeImmutable('2027-03-07T09:00:00Z'));
        $rows = $this->rows($this->as($this->owner, 'GET', $this->path('hours')));
        self::assertSame(['Kunle Bello', 'Tunde Yusuf', 'Grace Okon'], Vec\keys($rows), 'a removed person comes after the shift\'s current people');
        $row = $rows['Grace Okon'];
        self::assertSame([$shift, $this->grace, true, 476, 476, 'not_clocked_out', false], [$row['shiftId'], $row['staffId'], $row['removed'], $row['workedMinutes'], $row['assumedMinutes'], $row['mark'], $row['stillOn']]);
        $rates = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/budget/staff-rates');
        self::assertSame(200, $this->statusCode(), Json\encode($rates));
        self::assertSame(['total' => '35800.00', 'minutes' => 956, 'assumedMinutes' => 476], [
            'total' => Type\shape(['total' => Type\string()], true)->coerce($rates['worked'])['total'],
            'minutes' => Type\shape(['minutes' => Type\int()], true)->coerce($rates['worked'])['minutes'],
            'assumedMinutes' => Type\shape(['assumedMinutes' => Type\int()], true)->coerce($rates['worked'])['assumedMinutes'],
        ], 'her 476 minutes at her own 3,000 an hour, beside Kunle at the job\'s 1,500');

        $path = $this->path('hours/' . $shift . '/' . $this->grace);
        $refused = $this->as($this->owner, 'PUT', $path, ['clockedInAt' => '2027-03-06T17:04', 'clockedOutAt' => null]);
        self::assertSame(422, $this->statusCode(), Json\encode($refused));
        self::assertStringContainsString('Enter the time they finished.', Json\encode($refused));

        $hours = $this->as($this->owner, 'PUT', $path, ['clockedInAt' => '2027-03-06T17:04', 'clockedOutAt' => '2027-03-07T00:34']);
        self::assertSame(200, $this->statusCode(), Json\encode($hours));
        $row = $this->rows($hours)['Grace Okon'];
        self::assertSame([true, 450, 0, null], [$row['removed'], $row['workedMinutes'], $row['assumedMinutes'], $row['mark']]);
    }

    #[Test]
    public function aShiftSomebodyClockedInOnKeepsThemAndItsJob(): void
    {
        $this->onShift($this->grace, '2027-03-06T17:00', '2027-03-07T01:00');
        $shift = $this->shiftOf($this->grace);
        $this->attend($this->grace, '2027-03-06T16:04:00Z', null);
        self::mockTime(new DateTimeImmutable('2027-03-06T20:00:00Z'));

        $unassigned = $this->as($this->owner, 'DELETE', $this->path('shifts/' . $shift . '/people/' . $this->grace));
        self::assertSame([409, 'staff_shift_worked'], [$this->statusCode(), $this->errorCode()], Json\encode($unassigned));
        self::assertStringContainsString('Grace Okon has worked this shift, so they stay on it.', Json\encode($unassigned));

        $removed = $this->as($this->owner, 'DELETE', $this->path('jobs/' . $this->jobId));
        self::assertSame([409, 'staff_job_worked'], [$this->statusCode(), $this->errorCode()], Json\encode($removed));
        self::assertStringContainsString('Someone has worked a shift in this job, so it stays.', Json\encode($removed));

        $this->as($this->owner, 'DELETE', $this->path($this->grace));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'DELETE', $this->path('jobs/' . $this->jobId));
        self::assertSame([409, 'staff_job_worked'], [$this->statusCode(), $this->errorCode()], 'with nobody left on its shifts, its hours still keep the job');
    }

    #[Test]
    public function aJoinCodeNamingAShiftPutsItsRedeemerOnItAndClocksThemInWhileTheWindowIsOpen(): void
    {
        $this->onShift($this->grace, '2027-03-06T17:00', '2027-03-07T01:00');
        $shiftId = $this->shiftOf($this->grace);
        $made = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/door-codes', ['role' => 'can_work_floor', 'useCap' => 5, 'expiresAt' => '2027-03-07T00:00:00+00:00', 'shiftId' => $shiftId]);
        self::assertSame(201, $this->statusCode(), Json\encode($made));
        $code = Type\shape(['code' => Type\string(), 'shift' => Type\shape(['id' => Type\string(), 'job' => Type\string(), 'level' => Type\string(), 'startsAt' => Type\string(), 'status' => Type\string()], true)], true)->coerce($made['doorCode'] ?? null);
        self::assertSame([$shiftId, 'Waiter', 'can_work_floor', '2027-03-06T17:00:00+01:00', 'open'], [$code['shift']['id'], $code['shift']['job'], $code['shift']['level'], $code['shift']['startsAt'], $code['shift']['status']]);

        self::mockTime(new DateTimeImmutable('2027-03-06T15:10:00Z'));
        $tunde = $this->account('tunde@example.com', 'Tunde Bakare');
        self::service(RecordingHub::class)->published = [];
        $this->as($tunde, 'POST', '/api/door-codes/' . $code['code'] . '/redeem', []);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $joinedAndIn = $this->whosHereSignals();
        $rosterJoinedAndIn = $this->rosterPublishes();

        $rows = $this->rows($this->as($this->owner, 'GET', $this->path('hours')));
        self::assertSame('Waiter', $rows['Tunde Bakare']['job'] ?? null, Json\encode($rows));
        self::assertSame('2027-03-06T16:10:00+01:00', $rows['Tunde Bakare']['clockedInAt'] ?? null, 'clocked in at the moment they redeemed');

        $early = $this->account('ada@example.com', 'Ada Obi');
        self::mockTime(new DateTimeImmutable('2027-03-06T14:00:00Z'));
        self::service(RecordingHub::class)->published = [];
        $this->as($early, 'POST', '/api/door-codes/' . $code['code'] . '/redeem', []);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($this->whosHereSignals() + 1, $joinedAndIn, 'a redemption that clocks in signals once more than one that only joins the roster');
        self::assertSame($this->rosterPublishes() + 1, $rosterJoinedAndIn, 'and republishes the roster, so the Can\'t make it mark it cleared leaves Jobs and shifts at once');
        $rows = $this->rows($this->as($this->owner, 'GET', $this->path('hours')));
        self::assertArrayHasKey('Ada Obi', $rows, 'put on the shift');
        self::assertNull($rows['Ada Obi']['clockedInAt'], 'but not clocked in before the window opens');
    }

    #[Test]
    public function aJoinCodesShiftSetsItsLevelAndIsNeverOneThatRunsTheFloorOrHasEnded(): void
    {
        $this->onShift($this->grace, '2027-03-06T17:00', '2027-03-07T01:00');
        $shiftId = $this->shiftOf($this->grace);
        $made = $this->as($this->owner, 'POST', $this->codes(), ['role' => 'can_check_in', 'useCap' => 5, 'expiresAt' => '2027-03-07T00:00:00+00:00', 'shiftId' => $shiftId]);
        self::assertSame(422, $this->statusCode(), 'a level other than the shift job\'s');
        self::assertSame(['role'], $this->fields($made['violations'] ?? null));

        $this->as($this->owner, 'PUT', $this->path('jobs/' . $this->jobId), ['name' => 'Waiter', 'access' => 'run']);
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $refused = $this->as($this->owner, 'POST', $this->codes(), ['role' => 'can_work_floor', 'useCap' => 5, 'expiresAt' => '2027-03-07T00:00:00+00:00', 'shiftId' => $shiftId]);
        self::assertSame(422, $this->statusCode());
        self::assertSame('https://soirely.com/errors/level_not_allowed_for_code', $refused['type'] ?? null, Json\encode($refused));

        $this->as($this->owner, 'PUT', $this->path('jobs/' . $this->jobId), ['name' => 'Waiter', 'access' => 'floor']);
        self::mockTime(new DateTimeImmutable('2027-03-07T00:00:00Z'));
        $over = $this->as($this->owner, 'POST', $this->codes(), ['role' => 'can_work_floor', 'useCap' => 5, 'expiresAt' => '2027-03-07T00:30:00+00:00', 'shiftId' => $shiftId]);
        self::assertSame(422, $this->statusCode(), 'at its scheduled end');
        self::assertSame(['shiftId'], $this->fields($over['violations'] ?? null));
    }

    #[Test]
    public function aFullShiftAndAnEndedOneRedeemAsACodeNamingNoShiftAndSayWhich(): void
    {
        $this->onShift($this->grace, '2027-03-06T17:00', '2027-03-07T01:00');
        $code = $this->shiftCode('2027-03-07T00:50:00+00:00');
        $joined = [];

        foreach (['tunde@example.com' => 'Tunde Bakare', 'ada@example.com' => 'Ada Obi'] as $address => $name) {
            $joined[] = $this->as($this->account($address, $name), 'POST', '/api/door-codes/' . $code . '/redeem', [])['shift'] ?? null;
        }

        self::assertSame([['landsOn' => 'night'], ['landsOn' => 'night']], $joined);
        $full = $this->as($this->account('bola@example.com', 'Bola Ade'), 'POST', '/api/door-codes/' . $code . '/redeem', []);
        self::assertSame(201, $this->statusCode(), Json\encode($full));
        self::assertSame(['landsOn' => 'in', 'notJoined' => 'full', 'job' => 'Waiter'], $full['shift'] ?? null);
        self::assertSame('can_work_floor', $full['role'] ?? null, 'still in, at the code\'s level');
        self::assertSame(['full', []], $this->codeShift(), 'the card says Shift full, and Make a door code no longer offers it');

        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $this->shiftOf($this->grace) . '/people/' . $this->grace));
        self::mockTime(new DateTimeImmutable('2027-03-07T00:10:00Z'));
        $ended = $this->as($this->account('chidi@example.com', 'Chidi Eze'), 'POST', '/api/door-codes/' . $code . '/redeem', []);
        self::assertSame(['landsOn' => 'in', 'notJoined' => 'ended', 'job' => 'Waiter'], $ended['shift'] ?? null, 'a free place, but past its end');
        self::assertSame(['ended', []], $this->codeShift(), 'the card says Shift over');
        $rows = $this->rows($this->as($this->owner, 'GET', $this->path('hours')));
        self::assertArrayNotHasKey('Bola Ade', $rows);
        self::assertArrayNotHasKey('Chidi Eze', $rows);
    }

    #[Test]
    public function aRedeemerOnTheShiftHasMyNightAtTheCodesLevelAndClocksOutTherePastAccess(): void
    {
        $this->onShift($this->grace, '2027-03-06T17:00', '2027-03-07T01:00');
        $code = $this->shiftCode('2027-03-07T00:00:00+00:00');
        self::mockTime(new DateTimeImmutable('2027-03-06T14:00:00Z'));
        $ada = $this->account('ada@example.com', 'Ada Obi');
        $this->as($ada, 'POST', '/api/door-codes/' . $code . '/redeem', []);
        $this->as($this->owner, 'PUT', $this->path('jobs/' . $this->jobId), ['name' => 'Waiter', 'access' => 'check_in']);

        $night = $this->as($ada, 'GET', $this->mine());
        self::assertSame(200, $this->statusCode(), Json\encode($night));
        self::assertFalse($night['checksIn'] ?? null, 'the job\'s later level adds none to the code\'s');
        self::assertSame('before', Type\shape(['phase' => Type\string()], true)->coerce($night['clock'] ?? null)['phase']);

        self::mockTime(new DateTimeImmutable('2027-03-06T15:30:00Z'));
        self::assertSame('recorded', $this->as($ada, 'POST', $this->mine() . '/clock', ['action' => 'in'])['outcome'] ?? null);
        $again = $this->as($ada, 'POST', '/api/door-codes/' . $code . '/redeem', []);
        self::assertSame([true, ['landsOn' => 'night']], [$again['again'] ?? null, $again['shift'] ?? null]);
        self::assertSame('2027-03-06T16:30:00+01:00', $this->rows($this->as($this->owner, 'GET', $this->path('hours')))['Ada Obi']['clockedInAt'] ?? null, 'signing back in clocks nobody in again');

        self::mockTime(new DateTimeImmutable('2027-03-07T02:30:00Z'));
        $out = $this->as($ada, 'POST', $this->mine() . '/clock', ['action' => 'out']);
        self::assertSame('recorded', $out['outcome'] ?? null, Json\encode($out));
    }

    #[Test]
    public function makeADoorCodeOffersOnlyTheShiftsACodeCanFill(): void
    {
        $this->onShift($this->grace, '2027-03-06T17:00', '2027-03-07T01:00');
        $shiftId = $this->shiftOf($this->grace);
        self::assertSame([[$shiftId, 'Waiter', 'can_work_floor', 3, 1]], $this->offered(), 'a free place, before its end, at a level a code may give');

        $this->as($this->owner, 'PUT', $this->path('jobs/' . $this->jobId), ['name' => 'Waiter', 'access' => 'run']);
        self::assertSame([], $this->offered(), 'never a shift that runs the floor');

        $this->as($this->owner, 'PUT', $this->path('jobs/' . $this->jobId), ['name' => 'Waiter', 'access' => 'floor']);
        self::mockTime(new DateTimeImmutable('2027-03-07T00:00:00Z'));
        self::assertSame([], $this->offered(), 'nor one at its scheduled end');
    }

    #[Test]
    public function aJoinCodeCannotNameAShiftOnAnotherEvent(): void
    {
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/door-codes', ['role' => 'can_view', 'useCap' => 5, 'expiresAt' => '2027-03-07T00:00:00+00:00', 'shiftId' => '0190a0a0-0000-7000-8000-000000000000']);
        self::assertSame(404, $this->statusCode());
    }

    /** @return list<array{string, string, string, int, int}> */
    private function offered(): array
    {
        $shifts = Type\vec(Type\shape(['id' => Type\string(), 'job' => Type\string(), 'level' => Type\string(), 'places' => Type\int(), 'taken' => Type\int()], true))->coerce($this->as($this->owner, 'GET', $this->codes())['shifts'] ?? null);

        return Vec\map($shifts, static fn (array $one): array => [$one['id'], $one['job'], $one['level'], $one['places'], $one['taken']]);
    }

    /** @return array{string, list<mixed>} the first code's shift status, and the shifts Make a door code offers */
    private function codeShift(): array
    {
        $listed = $this->as($this->owner, 'GET', $this->codes());
        $card = Type\vec(Type\shape(['shift' => Type\shape(['status' => Type\string()], true)], true))->coerce($listed['doorCodes'] ?? null)[0] ?? self::fail('no code');

        return [$card['shift']['status'], Type\vec(Type\mixed())->coerce($listed['shifts'] ?? null)];
    }

    /** @return array<string, mixed> */
    private function card(User $user): array
    {
        $night = $this->as($user, 'POST', '/api/staff-links/night', ['token' => $this->link($this->grace, fresh: false)]);

        return Type\dict(Type\string(), Type\mixed())->coerce($night['clock'] ?? null);
    }

    /** @return array<string, mixed> */
    private function clock(User $user, string $action): array
    {
        return $this->as($user, 'POST', '/api/staff-links/clock', ['token' => $this->link($this->grace, fresh: false), 'action' => $action]);
    }

    private function attend(string $staffId, string $in, ?string $out): void
    {
        $entry = $this->entry($staffId);
        $shift = Iter\first(Vec\filter(self::em()->getRepository(\App\Entity\StaffShift::class)->findAll(), static fn ($one): bool => Iter\contains($one->getPeople(), $entry))) ?? self::fail('no shift');
        $attendance = new ShiftAttendance($shift, $entry);
        $attendance->clockIn(new DateTimeImmutable($in));

        if (null !== $out) {
            $attendance->clockOut(new DateTimeImmutable($out));
        }

        self::em()->persist($attendance);
        self::em()->flush();
    }

    private function shiftOf(string $staffId): string
    {
        $shifts = Type\vec(Type\shape(['id' => Type\string(), 'people' => Type\vec(Type\string())], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['shifts'] ?? null);

        return (Iter\search($shifts, static fn (array $one): bool => Iter\contains($one['people'], $staffId)) ?? self::fail('no shift'))['id'];
    }

    /**
     * @param array<string, mixed> $hours
     *
     * @return array<string, array<string, mixed>>
     */
    private function rows(array $hours): array
    {
        $rows = [];

        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($hours['rows'] ?? null) as $row) {
            $rows[Type\string()->coerce($row['name'])] = $row;
        }

        return $rows;
    }

    private function signedIn(): User
    {
        if (!$this->onAShift) {
            $this->onShift($this->grace, '2027-03-06T17:00', '2027-03-07T01:00');
        }

        $token = $this->link($this->grace);
        $this->post('/api/staff-links/sign-in/send', ['token' => $token, 'adultConfirmed' => true]);
        $handle = Type\string()->coerce($this->last()['handle'] ?? null);
        $this->post('/api/staff-links/sign-in', ['token' => $token, 'handle' => $handle, 'code' => $this->codeTo(self::NUMBER)]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::em()->clear();

        return self::em()->getRepository(PhoneNumber::class)->findOneBy(['number' => self::NUMBER])?->getUser() ?? self::fail('no account');
    }

    private function link(string $staffId, bool $fresh = true): string
    {
        if (!$fresh && null !== $this->token) {
            return $this->token;
        }

        $answer = $this->as($this->owner, 'POST', $this->path($staffId . '/link'));
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return $this->token = Str\after_last(Type\string()->coerce($answer['url'] ?? null), '/') ?? self::fail('no token');
    }

    private function whosHereSignals(): int
    {
        $topic = 'events/' . $this->eventId . '/whos-here';

        return Iter\count(Vec\filter(self::service(RecordingHub::class)->published, static fn (Update $update): bool => [$topic] === $update->getTopics()));
    }

    private function rosterPublishes(): int
    {
        $topic = RealtimeTopic::EventStaff->for($this->eventId);

        return Iter\count(Vec\filter(self::service(RecordingHub::class)->published, static fn (Update $update): bool => [$topic] === $update->getTopics()));
    }

    private function event(): Event
    {
        return self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
    }

    private function entry(string $staffId): StaffMember
    {
        return self::em()->find(StaffMember::class, $staffId) ?? self::fail('no entry');
    }

    private function onShift(string $staffId, string $startsAt, string $endsAt): void
    {
        $this->onAShift = $this->onAShift || $staffId === $this->grace;
        $this->as($this->owner, 'POST', $this->path('shifts'), ['job' => $this->jobId, 'startsAt' => $startsAt, 'endsAt' => $endsAt, 'needed' => 3]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $shifts = Type\vec(Type\shape(['id' => Type\string(), 'startsAt' => Type\string()], true))->coerce($this->last()['shifts'] ?? null);
        $shift = Iter\search($shifts, static fn (array $one): bool => Str\starts_with($one['startsAt'], $startsAt) && Str\starts_with(Type\string()->coerce($one['endsAt'] ?? null), $endsAt)) ?? self::fail('no shift');
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $shift['id'] . '/people/' . $staffId));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
    }

    private function person(string $name, string $mobile): string
    {
        $this->as($this->owner, 'POST', $this->path(''), ['fullName' => $name, 'job' => $this->jobId, 'mobile' => ['countryCode' => 'NG', 'number' => $mobile]]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return Type\shape(['id' => Type\string()], true)->coerce($this->last()['staff'] ?? null)['id'];
    }

    /** The event's own job of that name, or a new one. */
    private function newJob(string $name): string
    {
        $this->as($this->owner, 'POST', $this->path('jobs'), ['name' => $name, 'access' => 'view']);
        self::assertContains($this->statusCode(), [201, 422], Json\encode($this->last()));
        $jobs = Type\vec(Type\shape(['id' => Type\string(), 'name' => Type\string()], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['jobs'] ?? null);

        return (Iter\search($jobs, static fn (array $job): bool => $name === $job['name']) ?? self::fail('no job ' . $name))['id'];
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2027-03-06T16:00',
            'endsAt' => '2027-03-07T02:00',
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function shiftCode(string $expiresAt): string
    {
        $made = $this->as($this->owner, 'POST', $this->codes(), ['role' => 'can_work_floor', 'useCap' => 10, 'expiresAt' => $expiresAt, 'shiftId' => $this->shiftOf($this->grace)]);
        self::assertSame(201, $this->statusCode(), Json\encode($made));

        return Type\shape(['code' => Type\string()], true)->coerce($made['doorCode'] ?? null)['code'];
    }

    /** @return list<string> */
    private function fields(mixed $violations): array
    {
        return Vec\map(Type\vec(Type\shape(['propertyPath' => Type\string()], true))->coerce($violations), static fn (array $one): string => $one['propertyPath']);
    }

    private function codes(): string
    {
        return '/api/events/' . $this->eventId . '/door-codes';
    }

    private function mine(): string
    {
        return '/api/events/' . $this->eventId . '/my-night';
    }

    private function path(string $rest): string
    {
        return '' === $rest ? '/api/events/' . $this->eventId . '/staff' : '/api/events/' . $this->eventId . '/staff/' . $rest;
    }

    private function account(string $address, string $name): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    /** @param array<string, mixed> $body */
    private function post(string $path, array $body): void
    {
        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode($body));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, #[SensitiveParameter] ?array $body = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ], content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function errorCode(): ?string
    {
        $type = $this->last()['type'] ?? null;

        return \is_string($type) ? Str\after_last($type, '/') : null;
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
