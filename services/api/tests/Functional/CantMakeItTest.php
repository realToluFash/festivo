<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Messaging\NotificationPreferenceSetter;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\PushTargets;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Staff\Attendance\Clocking;
use App\Domain\User\TokenIssuer;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\StaffMember;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\PushTargetKind;
use App\Enum\SeededRole;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingPushSender;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** Can't make it, said from the person's own link, and those who manage the staff told at once (sc-112434). */
final class CantMakeItTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    private string $jobId;

    private string $ada;

    private User $adaAccount;

    private string $token;

    private string $evening;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2027-03-01T10:00:00Z'));
        $this->owner = $this->account('owner@ire.events', 'Ifeoma Nduka');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->newEvent();
        $this->jobId = $this->newJob('Bartender');
        $this->ada = $this->person('Ada Obi', '0803 111 0009');
        $this->evening = $this->newShift('2027-03-06T18:00', '2027-03-06T23:00');
        $this->assign($this->evening, $this->ada);
        $this->token = $this->link($this->ada);
        $this->adaAccount = $this->account('ada@example.com', 'Ada Obi');
        $this->linked($this->ada, $this->adaAccount);
        $this->withPush($this->owner, 'owner');
    }

    #[Test]
    public function aMarkTellsThoseWhoManageTheStaffAtOnceByPushAlone(): void
    {
        self::assertSame(['cantMakeIt' => true], $this->press($this->adaAccount, $this->evening, true));
        self::assertSame(200, $this->statusCode());
        $this->work();

        self::assertSame([['Ifeoma Nduka', 'Owambe', 'Ada Obi can’t make their Bartender shift, Saturday 18:00 to 23:00.', '/app/events/' . $this->eventId . '/staff']], $this->pushes());
        self::assertTrue($this->audited('staff.cant_make_it'));
    }

    #[Test]
    public function iCanMakeItAfterAllTakesTheMarkAwayAndTellsThemSo(): void
    {
        $this->press($this->adaAccount, $this->evening, true);
        $this->press($this->adaAccount, $this->evening, false);
        self::assertSame(200, $this->statusCode());
        $this->work();

        self::assertSame('Ada Obi can make their Bartender shift after all, Saturday 18:00 to 23:00.', $this->pushes()[1][2] ?? null);
        self::assertSame([], $this->marks());
        self::assertTrue($this->audited('staff.can_make_it'));
    }

    #[Test]
    public function pressingWhatIsAlreadySoTellsNobody(): void
    {
        $this->press($this->adaAccount, $this->evening, true);
        $this->press($this->adaAccount, $this->evening, true);
        $this->press($this->adaAccount, $this->shiftNotMarked(), false);
        $this->work();

        self::assertCount(1, $this->pushes());
    }

    #[Test]
    public function theOneWhoPressedIsNeverToldEvenWhenTheyManageTheStaff(): void
    {
        $dayo = $this->member('dayo@ire.events', 'Dayo Okafor', EventRole::Lead);
        $this->linked($this->ada, $dayo);
        $this->withPush($dayo, 'dayo');

        $this->press($dayo, $this->evening, true);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->work();

        self::assertSame(['Ifeoma Nduka'], Vec\map($this->pushes(), static fn (array $push): string => $push[0]));
    }

    #[Test]
    public function onlyThoseWhoManageTheStaffWithEventDayPushOnAreTold(): void
    {
        $kemi = $this->member('kemi@ire.events', 'Kemi Ade', EventRole::CanView);
        $this->withPush($kemi, 'kemi');
        $tunde = $this->member('tunde@ire.events', 'Tunde Bello', EventRole::CanEdit);
        $this->withPush($tunde, 'tunde');
        self::service(NotificationPreferenceSetter::class)->set(self::em()->find(User::class, $tunde->getId()) ?? self::fail('no user'), NotificationCategory::EventDay, NotificationChannel::Push, false);
        $bola = $this->member('bola@ire.events', 'Bola Ade', EventRole::CanEdit);
        $this->withPush($bola, 'bola');

        $this->press($this->adaAccount, $this->evening, true);
        $this->work();

        self::assertSame(['Bola Ade', 'Ifeoma Nduka'], Vec\sort(Vec\map($this->pushes(), static fn (array $push): string => $push[0])));
    }

    #[Test]
    public function theMarkIsMutedNever(): void
    {
        $this->as($this->owner, 'PUT', '/api/events/' . $this->eventId . '/mute', ['muted' => true]);
        $this->press($this->adaAccount, $this->evening, true);
        $this->work();

        self::assertCount(1, $this->pushes());
    }

    #[Test]
    public function theRosterReadsTheMarkOnTheShiftAndOnThePersonsOwnShiftsAndCountsThePlaceAsFilled(): void
    {
        $this->press($this->adaAccount, $this->evening, true);
        $plan = $this->as($this->owner, 'GET', $this->path(''));
        $shift = Iter\search(Type\vec(Type\shape(['id' => Type\string(), 'people' => Type\vec(Type\string()), 'cantMakeIt' => Type\vec(Type\string())], true))->coerce($plan['shifts'] ?? null), fn (array $one): bool => $one['id'] === $this->evening) ?? self::fail('no shift');
        $entry = Iter\search(Type\vec(Type\shape(['id' => Type\string(), 'shifts' => Type\vec(Type\shape(['id' => Type\string(), 'cantMakeIt' => Type\bool()], true))], true))->coerce($plan['staff'] ?? null), fn (array $one): bool => $one['id'] === $this->ada) ?? self::fail('no entry');

        self::assertSame([[$this->ada], [$this->ada]], [$shift['people'], $shift['cantMakeIt']]);
        self::assertSame([['id' => $this->evening, 'cantMakeIt' => true]], Vec\map($entry['shifts'], static fn (array $one): array => Dict\select_keys($one, ['id', 'cantMakeIt'])));
    }

    #[Test]
    public function theLinkBeforeItOpensReadsTheMarkOnTheShift(): void
    {
        $this->press($this->adaAccount, $this->evening, true);
        $look = $this->look($this->adaAccount);
        $shifts = Type\vec(Type\shape(['id' => Type\string(), 'cantMakeIt' => Type\bool(), 'changeable' => Type\bool()], true))->coerce($look['shifts'] ?? null);

        self::assertSame([['id' => $this->evening, 'cantMakeIt' => true, 'changeable' => true]], Vec\map($shifts, static fn (array $one): array => Dict\select_keys($one, ['id', 'cantMakeIt', 'changeable'])));
        self::assertSame('Ìrè Events', $look['organisation'] ?? null);
    }

    #[Test]
    public function anotherAccountIsAnsweredAsForALinkThatDoesNotExistAndNothingIsRecorded(): void
    {
        $kemi = $this->account('kemi@ade.ng', 'Kemi Ade');

        $this->press($kemi, $this->evening, true);
        self::assertSame(404, $this->statusCode());
        $this->press(null, $this->evening, true);
        self::assertSame(404, $this->statusCode());
        self::assertSame([], $this->marks());
    }

    #[Test]
    public function aShiftThatIsNotTheirsIsAnsweredAsNotFound(): void
    {
        $this->press($this->adaAccount, $this->shiftNotMarked(assign: false), true);

        self::assertSame(404, $this->statusCode());
        self::assertSame([], $this->marks());
    }

    #[Test]
    public function fromTheShiftsStartNothingIsRecorded(): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-06T17:00:00Z'));

        $this->press($this->adaAccount, $this->evening, true);

        self::assertSame([409, 'https://soirely.com/errors/staff_shift_started'], [$this->statusCode(), $this->last()['type'] ?? null]);
        self::assertSame([], $this->marks());
        $this->work();
        self::assertSame([], $this->pushes());
    }

    #[Test]
    public function aMarkCannotBeTakenAwayOnceTheShiftHasStarted(): void
    {
        $this->press($this->adaAccount, $this->evening, true);
        self::mockTime(new DateTimeImmutable('2027-03-06T17:00:00Z'));

        $this->press($this->adaAccount, $this->evening, false);

        self::assertSame(409, $this->statusCode());
        self::assertCount(1, $this->marks());
    }

    #[Test]
    public function onceTheEventIsOverItIsRefusedAsConcluded(): void
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $event->end(new DateTimeImmutable());
        self::em()->flush();

        $this->press($this->adaAccount, $this->evening, true);

        self::assertSame([409, 'https://soirely.com/errors/event_concluded'], [$this->statusCode(), $this->last()['type'] ?? null]);
        self::assertSame([], $this->marks());
    }

    #[Test]
    public function clockingInTakesTheMarkAwayAndTellsNobody(): void
    {
        $this->press($this->adaAccount, $this->evening, true);
        $this->work();
        self::mockTime(new DateTimeImmutable('2027-03-06T16:30:00Z'));

        self::service(Clocking::class)->clockIn($this->entry($this->ada), null);
        $this->work();

        self::assertSame([], $this->marks());
        self::assertCount(1, $this->pushes());
    }

    #[Test]
    public function unassigningTakesTheMarkAwayAndEditTimesKeepsIt(): void
    {
        $this->press($this->adaAccount, $this->evening, true);
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $this->evening), ['job' => $this->jobId, 'startsAt' => '2027-03-06T19:00', 'endsAt' => '2027-03-06T23:00', 'needed' => 2]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertCount(1, $this->marks());

        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $this->evening . '/people/' . $this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));

        self::assertSame([], $this->marks());
    }

    #[Test]
    public function anUnassignWithAMarkTellsThemAsItDoesWithout(): void
    {
        $this->withPush($this->adaAccount, 'ada');
        $this->briefed($this->ada);
        $this->press($this->adaAccount, $this->evening, true);
        $this->work();

        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $this->evening . '/people/' . $this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([['Ada Obi', 'Your shifts have changed · Owambe', [
            'You no longer have the shift from Saturday 18:00 to 23:00.',
            'You have no shift at Owambe for now. You are still on the staff.',
        ]]], Vec\map(
            Vec\filter(self::service(RecordingPushSender::class)->sent, static fn (array $sent): bool => 'Ada Obi' === $sent['recipient']->name),
            static fn (array $sent): array => [$sent['recipient']->name, $sent['notification']->subject, $sent['notification']->lines],
        ));
    }

    #[Test]
    public function removingThePersonTakesTheMarkAway(): void
    {
        $this->press($this->adaAccount, $this->evening, true);

        $this->as($this->owner, 'DELETE', $this->path($this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));

        self::assertSame([], $this->marks());
    }

    #[Test]
    public function theDayBeforeReminderSkipsADayWhoseShiftsAreAllMarkedAndTheCardLeavesThemOut(): void
    {
        $bisi = $this->person('Bisi Ade', '0803 111 0010');
        $this->assign($this->evening, $bisi);
        $this->linked($bisi, $this->account('bisi@example.com', 'Bisi Ade'));
        $this->withPush($this->adaAccount, 'ada');
        $this->withPush($this->entry($bisi)->getAccount() ?? self::fail('no account'), 'bisi');
        $this->briefed($this->ada);
        $this->briefed($bisi);
        self::assertSame(2, $this->nextCount());

        $this->press($this->adaAccount, $this->evening, true);
        self::assertSame(1, $this->nextCount());
        $this->at('2027-03-05T09:00:00Z');

        self::assertSame(['Bisi Ade'], Vec\map($this->reminders(), static fn (array $sent): string => $sent['recipient']->name));
    }

    #[Test]
    public function aDayWithOneShiftStillToWorkIsStillReminded(): void
    {
        $late = $this->newShift('2027-03-06T23:00', '2027-03-07T01:00');
        $this->assign($late, $this->ada);
        $this->withPush($this->adaAccount, 'ada');
        $this->briefed($this->ada);

        $this->press($this->adaAccount, $this->evening, true);
        self::assertSame(1, $this->nextCount());
        $this->at('2027-03-05T09:00:00Z');

        self::assertSame(['Ada Obi'], Vec\map($this->reminders(), static fn (array $sent): string => $sent['recipient']->name));
    }

    #[Test]
    public function theReminderCarriesTheFirstShiftStillUnmarkedWhenTheDaysFirstIsMarked(): void
    {
        $noon = $this->shiftNotMarked();
        $this->withPush($this->adaAccount, 'ada');
        $this->briefed($this->ada);

        $this->press($this->adaAccount, $noon, true);
        $this->at('2027-03-05T09:00:00Z');

        self::assertSame(
            [[true, false, 'Bartender at Harbour Hall.']],
            Vec\map($this->reminders(), static fn (array $sent): array => [
                Str\contains($sent['notification']->subject, '18:00'),
                Str\contains($sent['notification']->subject, '12:00'),
                $sent['notification']->body,
            ]),
        );
    }

    /** sc-112423: before the link opens, the app's Your night is the person's own shifts still to start, and nothing else of the event. */
    #[Test]
    public function theAppBeforeTheWindowShowsTheirOwnShiftsAlone(): void
    {
        $this->as($this->adaAccount, 'GET', '/api/events/' . $this->eventId . '/my-night');
        self::assertSame(404, $this->statusCode());
        $night = $this->as($this->adaAccount, 'GET', '/api/events/' . $this->eventId . '/my-night/ahead');
        self::assertSame(200, $this->statusCode(), Json\encode($night));

        self::assertSame(['event', 'from', 'organisation', 'longEvent', 'shifts'], Vec\keys($night));
        self::assertSame('2027-03-06T06:00:00+01:00', $night['from']);
        self::assertSame('Ìrè Events', $night['organisation']);
        self::assertSame(
            [['id' => $this->evening, 'job' => 'Bartender', 'startsAt' => '2027-03-06T18:00:00+01:00', 'endsAt' => '2027-03-06T23:00:00+01:00', 'cantMakeIt' => false, 'changeable' => true]],
            $night['shifts'],
        );
    }

    #[Test]
    public function theAppMarksAndUnmarksTheirOwnShiftBeforeTheWindowAndTellsTheOrganiser(): void
    {
        self::assertSame(['cantMakeIt' => true], $this->pressInApp($this->adaAccount, $this->evening, true));
        self::assertSame(200, $this->statusCode());
        self::assertSame([$this->evening], $this->marks());
        self::assertTrue(Type\shape(['shifts' => Type\vec(Type\shape(['cantMakeIt' => Type\bool()], true))], true)->coerce($this->as($this->adaAccount, 'GET', '/api/events/' . $this->eventId . '/my-night/ahead'))['shifts'][0]['cantMakeIt']);

        $this->pressInApp($this->adaAccount, $this->evening, false);
        self::assertSame(200, $this->statusCode());
        self::assertSame([], $this->marks());
        $this->work();

        self::assertSame(['Ada Obi can’t make their Bartender shift, Saturday 18:00 to 23:00.', 'Ada Obi can make their Bartender shift after all, Saturday 18:00 to 23:00.'], Vec\map($this->pushes(), static fn (array $push): string => $push[2]));
    }

    #[Test]
    public function theAppMarksInsideTheWindowAndIsRefusedFromTheStart(): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-06T16:00:00Z'));
        $this->as($this->adaAccount, 'GET', '/api/events/' . $this->eventId . '/my-night/ahead');
        self::assertSame(404, $this->statusCode());
        $this->pressInApp($this->adaAccount, $this->evening, true);
        self::assertSame(200, $this->statusCode());

        self::mockTime(new DateTimeImmutable('2027-03-06T17:00:00Z'));
        $this->pressInApp($this->adaAccount, $this->evening, false);
        self::assertSame(409, $this->statusCode());
        self::assertSame([$this->evening], $this->marks());
    }

    #[Test]
    public function inTheAppAnybodyButThePersonIsAnsweredNotFound(): void
    {
        $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/my-night/ahead');
        self::assertSame(404, $this->statusCode());
        $this->pressInApp($this->owner, $this->evening, true);
        self::assertSame(404, $this->statusCode());
        $this->pressInApp($this->account('kemi@ade.ng', 'Kemi Ade'), $this->evening, true);
        self::assertSame(404, $this->statusCode());
        $this->pressInApp($this->adaAccount, $this->shiftNotMarked(false), true);
        self::assertSame(404, $this->statusCode());

        self::assertSame([], $this->marks());
    }

    /** sc-112423: S3 carries Can't make it while a shift of theirs that day is still to mark, and names the day it is for; a day all marked has no reminder at all. */
    #[Test]
    public function theReminderCarriesCantMakeItWhileAShiftThatDayIsUnmarked(): void
    {
        $late = $this->newShift('2027-03-06T23:00', '2027-03-07T01:00');
        $this->assign($late, $this->ada);
        $this->withPush($this->adaAccount, 'ada');
        $this->briefed($this->ada);
        $this->press($this->adaAccount, $this->evening, true);
        $this->at('2027-03-05T09:00:00Z');

        self::assertSame(
            [['shift_reminder', '/app/events/' . $this->eventId . '/my-night?day=2027-03-06']],
            Vec\map($this->reminders(), static fn (array $sent): array => [$sent['notification']->actions, $sent['notification']->place]),
        );
    }

    /** @return array<string, mixed> */
    private function pressInApp(User $by, string $shiftId, bool $cant): array
    {
        return $this->as($by, 'POST', '/api/events/' . $this->eventId . '/my-night/' . ($cant ? 'cant-make-it' : 'can-make-it'), ['shiftId' => $shiftId]);
    }

    /** @return array<string, mixed> */
    private function press(?User $by, string $shiftId, bool $cant): array
    {
        $server = ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'];

        if (null !== $by) {
            $who = self::em()->find(User::class, $by->getId()) ?? self::fail('no user');
            $server['HTTP_AUTHORIZATION'] = 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who);
        }

        $this->client->request('POST', '/api/staff-links/' . ($cant ? 'cant-make-it' : 'can-make-it'), server: $server, content: Json\encode(['token' => $this->token, 'shiftId' => $shiftId]));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function look(User $by): array
    {
        $who = self::em()->find(User::class, $by->getId()) ?? self::fail('no user');
        $this->client->request('POST', '/api/staff-links/look', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
        ], content: Json\encode(['token' => $this->token]));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $this->last();
    }

    /** A second shift on the day, with Ada on it unless not. */
    private function shiftNotMarked(bool $assign = true): string
    {
        $shift = $this->newShift('2027-03-06T12:00', '2027-03-06T15:00');

        if ($assign) {
            $this->assign($shift, $this->ada);
        }

        return $shift;
    }

    /** @return list<string> */
    private function marks(): array
    {
        return Vec\map(self::em()->getConnection()->fetchFirstColumn('SELECT shift_id FROM shift_absences'), static fn (mixed $id): string => Type\string()->coerce($id));
    }

    private function nextCount(): ?int
    {
        $next = $this->as($this->owner, 'GET', $this->path('reminder'))['next'] ?? null;

        return null === $next ? null : Type\shape(['count' => Type\int()], true)->coerce($next)['count'];
    }

    private function audited(string $action): bool
    {
        return (int) self::em()->getConnection()->fetchOne('SELECT COUNT(*) FROM audit_entries WHERE action = ?', [$action]) > 0;
    }

    private function work(): void
    {
        do {
            $stepped = self::service(NotificationWorker::class)->step();
        } while ($stepped);
    }

    private function at(string $instant): void
    {
        self::mockTime(new DateTimeImmutable($instant));
        $this->work();
    }

    /** @return list<array{0: string, 1: string, 2: string, 3: ?string}> who, the title, the body and where it opens; the day-before reminders apart */
    private function pushes(): array
    {
        return Vec\map(
            Vec\filter(self::service(RecordingPushSender::class)->sent, static fn (array $sent): bool => !Str\starts_with($sent['notification']->subject, 'Your shift starts')),
            static fn (array $sent): array => [$sent['recipient']->name, $sent['notification']->subject, $sent['notification']->body, $sent['notification']->place],
        );
    }

    /** @return list<array{delivery: string, recipient: \App\Domain\Messaging\Model\Recipient, category: NotificationCategory, notification: \App\Domain\Messaging\Model\RenderedNotification, collapseKey: ?string}> */
    private function reminders(): array
    {
        return Vec\filter(self::service(RecordingPushSender::class)->sent, static fn (array $sent): bool => Str\starts_with($sent['notification']->subject, 'Your shift starts'));
    }

    private function linked(string $staffId, User $account): void
    {
        $this->entry($staffId)->linkAccount(self::em()->find(User::class, $account->getId()));
        self::em()->flush();
    }

    /** Signed in to the app with notifications allowed: a live session holding an Expo target. */
    private function withPush(User $account, string $label): void
    {
        $session = self::service(TokenIssuer::class)->issueFor(self::em()->find(User::class, $account->getId()) ?? self::fail('no user'))->sessionId;
        self::em()->flush();
        self::em()->getConnection()->executeStatement("UPDATE refresh_tokens SET expires_at = '2027-04-01' WHERE chain_id = :chain", ['chain' => $session->toRfc4122()]);
        self::service(PushTargets::class)->register($account->getId(), $session, PushTargetKind::Expo, 'ExponentPushToken[' . $label . ']');
    }

    private function briefed(string $staffId): void
    {
        $this->as($this->owner, 'POST', $this->path($staffId . '/briefing/link'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'POST', $this->path($staffId . '/briefing/sent'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    private function link(string $staffId): string
    {
        $answer = $this->as($this->owner, 'POST', $this->path($staffId . '/link'));
        self::assertSame(200, $this->statusCode(), Json\encode($answer));

        return Str\after_last(Type\string()->coerce($answer['url'] ?? null), '/') ?? self::fail('no token');
    }

    private function entry(string $staffId): StaffMember
    {
        self::em()->clear();

        return self::em()->find(StaffMember::class, $staffId) ?? self::fail('no entry');
    }

    private function assign(string $shiftId, string $staffId): void
    {
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $shiftId . '/people/' . $staffId));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
    }

    private function person(string $name, string $mobile): string
    {
        $this->as($this->owner, 'POST', $this->path(''), ['fullName' => $name, 'job' => $this->jobId, 'mobile' => ['countryCode' => 'NG', 'number' => $mobile]]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));

        return Type\shape(['id' => Type\string()], true)->coerce($this->last()['staff'] ?? null)['id'];
    }

    private function newJob(string $name): string
    {
        $this->as($this->owner, 'POST', $this->path('jobs'), ['name' => $name, 'access' => 'check_in']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $jobs = Type\vec(Type\shape(['id' => Type\string(), 'name' => Type\string()], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['jobs'] ?? null);

        return (Iter\search($jobs, static fn (array $job): bool => $name === $job['name']) ?? self::fail('no job ' . $name))['id'];
    }

    private function newShift(string $from, string $to): string
    {
        $known = Vec\map(Type\vec(Type\shape(['id' => Type\string()], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['shifts'] ?? null), static fn (array $shift): string => $shift['id']);
        $this->as($this->owner, 'POST', $this->path('shifts'), ['job' => $this->jobId, 'startsAt' => $from, 'endsAt' => $to, 'needed' => 2]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $shifts = Type\vec(Type\shape(['id' => Type\string(), 'startsAt' => Type\string()], true))->coerce($this->last()['shifts'] ?? null);

        return (Iter\search($shifts, static fn (array $shift): bool => Str\starts_with($shift['startsAt'], $from) && !Iter\contains($known, $shift['id'])) ?? self::fail('no shift at ' . $from))['id'];
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2027-03-06T10:00',
            'endsAt' => '2027-03-07T02:00',
            'venue' => ['name' => 'Harbour Hall', 'address' => null],
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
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

    private function member(string $address, string $name, EventRole $on): User
    {
        $user = $this->account($address, $name);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($user, $this->eventId, $on);

        return $user;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(User $user, string $method, string $path, ?array $body = null): array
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

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
