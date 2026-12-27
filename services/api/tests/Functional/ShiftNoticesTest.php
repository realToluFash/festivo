<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Messaging\Exception\Unreachable;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\PushTargets;
use App\Domain\Messaging\Sms\SmsKeywordAnswerer;
use App\Domain\Messaging\Webhook\SmsStatusWebhook;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Staff\ShiftNotice\ShiftChangeNotice;
use App\Domain\Staff\ShiftNotice\StaffRemovedNotice;
use App\Domain\User\TokenIssuer;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Entity\Guest;
use App\Entity\NotificationPreference;
use App\Entity\Organisation;
use App\Entity\ShiftAttendance;
use App\Entity\StaffMember;
use App\Entity\StaffShift;
use App\Entity\User;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\PushTargetKind;
use App\Enum\RealtimeTopic;
use App\Enum\WhatsAppConsentHow;
use App\Repository\StaffLinkTokenRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Double\Messaging\RecordingPushSender;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use RuntimeException;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Throwable;

/** A person whose briefing went is told of a change to their shifts, 15 minutes after the last edit, by push to the app they signed in to (sc-4333), or by text to the number on their roster entry when push cannot reach them (sc-96965). */
final class ShiftNoticesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    private string $jobId;

    private string $ada;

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
        $this->signedIn($this->ada, 'ada@example.com', withPush: true);
    }

    #[Test]
    public function nothingGoesBeforeTheBriefingWent(): void
    {
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T11:00:00Z');

        self::assertSame([], $this->pushes());
        self::assertNull($this->row($this->ada)['notice']);
    }

    #[Test]
    public function aChangeWaitsFifteenMinutesThenGoesByPushWithTheNewTimeAndTheOld(): void
    {
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');

        self::assertSame([
            'state' => 'waiting',
            'goesAt' => '2027-03-01T11:15:00+01:00',
            'changes' => [[
                'kind' => 'start_time',
                'start' => '2027-03-06T19:00:00+01:00',
                'end' => null,
                'oldStart' => '2027-03-06T18:00:00+01:00',
                'oldEnd' => null,
                'new' => null,
                'old' => null,
                'count' => 0,
                'on' => '2027-03-06T19:00:00+01:00',
                'dated' => false,
            ]],
        ], $this->row($this->ada)['notice']);

        self::assertSame('changed', $this->row($this->ada)['briefing']);
        $this->at('2027-03-01T10:14:00Z');
        self::assertSame([], $this->pushes());

        $this->at('2027-03-01T10:15:00Z');
        self::assertSame([['Your shift has changed · Owambe', ['Your start time is now 19:00 (was 18:00).'], '/app/events/' . $this->eventId . '/my-night']], $this->pushes());
        self::assertSame(['notice' => ['state' => 'told', 'at' => '2027-03-01T11:15:00+01:00', 'channel' => 'push', 'ending' => null], 'briefing' => 'sent'], $this->row($this->ada));
    }

    #[Test]
    public function anEditToTheEventThatTellsTheStaffNothingLeavesAWaitingChangeOnTime(): void
    {
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        self::mockTime(new DateTimeImmutable('2027-03-01T10:14:00Z'));
        $this->editEvent(['arrivalNote' => 'Use the side gate.']);
        $this->at('2027-03-01T10:15:00Z');

        self::assertCount(1, $this->pushes());
    }

    #[Test]
    public function editsWithinTheFifteenMinutesGoAsOneMessageWithTheFinalState(): void
    {
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:10:00Z');
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-07T01:00');
        $this->at('2027-03-01T10:16:00Z');
        self::assertSame([], $this->pushes());

        $this->at('2027-03-01T10:25:00Z');

        self::assertSame([['Your shift has changed · Owambe', [
            'Your start time is now 19:00 (was 18:00).',
            'Your end time is now Sunday 01:00 (was 23:00).',
        ], '/app/events/' . $this->eventId . '/my-night']], $this->pushes());
    }

    #[Test]
    public function anUnassignPutBackWithinTheFifteenMinutesSendsNothingAndClearsTheLine(): void
    {
        $this->briefed($this->ada);
        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $this->evening . '/people/' . $this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        self::assertSame('waiting', Type\shape(['state' => Type\string()], true)->coerce($this->row($this->ada)['notice'])['state']);

        $this->assign($this->evening, $this->ada);
        self::assertNull($this->row($this->ada)['notice']);

        $this->at('2027-03-01T11:00:00Z');
        self::assertSame([], $this->pushes());
    }

    #[Test]
    public function anUnassignOfTheLastShiftSaysTheyHaveNoneLeftAndAreStillOnTheStaff(): void
    {
        $this->briefed($this->ada);
        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $this->evening . '/people/' . $this->ada));
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([['Your shifts have changed · Owambe', [
            'You no longer have the shift from Saturday 18:00 to 23:00.',
            'You have no shift at Owambe for now. You are still on the staff.',
        ], '/app/events/' . $this->eventId . '/my-night']], $this->pushes());
    }

    #[Test]
    public function aSecondShiftIsNamedWithItsWeekday(): void
    {
        $sunday = $this->newShift('2027-03-07T12:00', '2027-03-07T18:00');
        $this->briefed($this->ada);
        $this->assign($sunday, $this->ada);
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(['You now have a shift from Sunday 12:00 to 18:00.'], $this->pushes()[0][1] ?? null);
    }

    #[Test]
    public function onAnEventOverMoreThanSevenDaysAShiftLineCarriesItsDate(): void
    {
        $this->editEvent(['endsAt' => '2027-03-14T22:00']);
        $sunday = $this->newShift('2027-03-14T12:00', '2027-03-14T18:00');
        $this->briefed($this->ada);
        $this->assign($sunday, $this->ada);
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(['You now have a shift from Sunday 14 Mar, 12:00 to 18:00.'], $this->pushes()[0][1] ?? null);
    }

    #[Test]
    public function anOldTimeOnAnotherDayThanTheStartIsNamedWithItsWeekday(): void
    {
        $this->editTimes($this->evening, '2027-03-06T18:00', '2027-03-07T01:00');
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-06T18:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(['Your end time is now 23:00 (was Sunday 01:00).'], $this->pushes()[0][1] ?? null);
    }

    #[Test]
    public function aNewDateIsToldAsTheDayWithTheOld(): void
    {
        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $this->evening . '/people/' . $this->ada));
        $this->briefed($this->ada);
        $this->editEvent(['startsAt' => '2027-03-13T16:00', 'endsAt' => '2027-03-14T02:00']);
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(['The date is now Saturday 13 Mar (was Saturday 6 Mar).'], $this->pushes()[0][1] ?? null);
    }

    #[Test]
    public function aUtcEndEditSendsNoShiftNoticeAndAStartMovedToAnotherDayDoes(): void
    {
        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $this->evening . '/people/' . $this->ada));
        $this->briefed($this->ada);
        $this->editEvent(['endsAt' => '2027-03-07T02:00Z']);
        self::assertSame(['notice' => null, 'briefing' => 'sent'], $this->row($this->ada));

        $this->editEvent(['startsAt' => '2027-03-13T15:00Z', 'endsAt' => '2027-03-14T01:00Z']);
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(['The date is now Saturday 13 Mar (was Saturday 6 Mar).'], $this->pushes()[0][1] ?? null);
    }

    #[Test]
    public function theToldLineGoesOnceTheBriefingIsMarkedSentAgain(): void
    {
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame('told', $this->row($this->ada)['notice']['state'] ?? null);

        $this->at('2027-03-01T11:00:00Z');
        $this->editTimes($this->evening, '2027-03-06T20:00', '2027-03-06T23:00');
        $this->briefed($this->ada);

        self::assertSame(['notice' => null, 'briefing' => 'sent'], $this->row($this->ada));
    }

    #[Test]
    public function theBriefingMarkedSentAgainTakesBackAChangeWaitingToGo(): void
    {
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->briefed($this->ada);
        $this->at('2027-03-01T11:00:00Z');

        self::assertSame([], $this->pushes());
    }

    #[Test]
    public function aPersonBriefedBeforeTheDeployIsRemindedButToldOfNoChangeUntilBriefedAgain(): void
    {
        $this->briefed($this->ada);
        self::em()->getConnection()->executeStatement('UPDATE staff_members SET told = NULL WHERE id = :id', ['id' => $this->ada]);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        self::assertSame(['notice' => null, 'briefing' => 'changed'], $this->row($this->ada));
        $this->at('2027-03-01T10:15:00Z');
        self::assertSame([], $this->pushes());

        $this->at('2027-03-05T09:00:00Z');
        self::assertSame([['Ada Obi', 'Your shift starts Saturday 6 Mar at 19:00 · Owambe', ['Bartender at Harbour Hall.']]], $this->reminders());

        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-06T20:00', '2027-03-06T23:00');
        $this->at('2027-03-05T09:15:00Z');

        self::assertSame([['Your shift has changed · Owambe', ['Your start time is now 20:00 (was 19:00).'], '/app/events/' . $this->eventId . '/my-night']], $this->pushes());
    }

    #[Test]
    public function aCopyOpenedButNeverMarkedAsSentIsABriefingThatWent(): void
    {
        $sunday = $this->newShift('2027-03-07T00:00', '2027-03-07T02:00');
        $this->assign($sunday, $this->ada);
        $token = $this->copiedLink($this->ada);
        self::mockTime(new DateTimeImmutable('2027-03-06T05:30:00Z'));
        $this->opened($token);
        self::assertSame(['notice' => null, 'briefing' => 'read'], $this->row($this->ada));

        $this->editTimes($sunday, '2027-03-07T00:30', '2027-03-07T02:00');
        $this->at('2027-03-06T05:45:00Z');
        self::assertSame([['Your shifts have changed · Owambe', '/app/events/' . $this->eventId . '/my-night']], Vec\map($this->pushes(), static fn (array $push): array => [$push[0], $push[2]]));

        $this->at('2027-03-06T09:00:00Z');
        self::assertContains(['Ada Obi', 'Your shift starts Sunday 7 Mar at 00:30 · Owambe', ['Bartender at Harbour Hall.']], $this->reminders());

        $this->as($this->owner, 'DELETE', $this->path($this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-06T09:15:00Z');

        self::assertSame(['Your shifts have changed · Owambe', 'You are no longer on the staff for Owambe on Saturday 6 Mar'], Vec\map($this->pushes(), static fn (array $push): string => $push[0]));
    }

    #[Test]
    public function anOpenWithAChangeWaitingRecordsNothingSoTheChangeStillGoes(): void
    {
        self::mockTime(new DateTimeImmutable('2027-03-06T05:30:00Z'));
        $token = $this->copiedLink($this->ada);
        $this->markedSent($this->ada);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->opened($token);
        self::assertSame('waiting', $this->row($this->ada)['notice']['state'] ?? null);

        $this->at('2027-03-06T05:45:00Z');

        self::assertSame([['Your shift has changed · Owambe', ['Your start time is now 19:00 (was 18:00).'], '/app/events/' . $this->eventId . '/my-night']], $this->pushes());
    }

    #[Test]
    public function anOpenOnceTheEventIsFinishedRecordsNothing(): void
    {
        $this->live();
        $token = $this->copiedLink($this->ada);
        self::mockTime(new DateTimeImmutable('2027-03-07T03:00:00Z'));
        $this->opened($token);

        self::assertSame(['notice' => null, 'briefing' => 'none'], $this->row($this->ada));
        self::assertNull(self::em()->getConnection()->fetchOne('SELECT told FROM staff_members WHERE id = :id', ['id' => $this->ada]));
    }

    #[Test]
    public function aNewVenueIsToldToEveryoneWhoseBriefingWent(): void
    {
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->signedIn($bisi, 'bisi@example.com', withPush: false);
        $this->briefed($this->ada);
        $this->editEvent(['venue' => ['name' => 'Eko Hotel', 'address' => null]]);
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([['Your shift has changed · Owambe', ['The venue is now Eko Hotel (was Harbour Hall).'], '/app/events/' . $this->eventId . '/my-night']], $this->pushes());
    }

    #[Test]
    public function aVenueChangeSetsChangedSinceSentClearedByThePushAndKeptWithNothingToReachThem(): void
    {
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->signedIn($bisi, 'bisi@example.com', withPush: false);
        $this->assign($this->evening, $bisi);
        $this->briefed($this->ada);
        $this->briefed($bisi);
        $this->withoutNumber($bisi);
        $this->editEvent(['venue' => ['name' => 'Eko Hotel', 'address' => null]]);

        $waiting = Type\shape(['state' => Type\string(), 'changes' => Type\vec(Type\shape(['kind' => Type\string(), 'new' => Type\string(), 'old' => Type\string()], true))], true)->coerce($this->row($this->ada)['notice']);
        self::assertSame('waiting', $waiting['state']);
        self::assertSame([['kind' => 'venue', 'new' => 'Eko Hotel', 'old' => 'Harbour Hall']], Vec\map($waiting['changes'], static fn (array $change): array => ['kind' => $change['kind'], 'new' => $change['new'], 'old' => $change['old']]));
        self::assertSame('changed', $this->row($this->ada)['briefing']);
        self::assertSame(['notice' => null, 'briefing' => 'changed'], $this->row($bisi));

        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(['notice' => ['state' => 'told', 'at' => '2027-03-01T11:15:00+01:00', 'channel' => 'push', 'ending' => null], 'briefing' => 'sent'], $this->row($this->ada));
        self::assertSame(['notice' => null, 'briefing' => 'changed'], $this->row($bisi));
    }

    #[Test]
    public function aDateChangeSetsChangedSinceSentAndPutBackWithinTheFifteenMinutesLeavesTheRowAsItWas(): void
    {
        $this->briefed($this->ada);
        $this->editEvent(['startsAt' => '2027-03-13T16:00', 'endsAt' => '2027-03-14T02:00']);

        self::assertSame('changed', $this->row($this->ada)['briefing']);
        self::assertSame('waiting', Type\shape(['state' => Type\string()], true)->coerce($this->row($this->ada)['notice'])['state']);

        $this->at('2027-03-01T10:05:00Z');
        $this->editEvent(['startsAt' => '2027-03-06T16:00', 'endsAt' => '2027-03-07T02:00']);
        $this->at('2027-03-01T10:30:00Z');

        self::assertSame([], $this->pushes());
        self::assertSame(['notice' => null, 'briefing' => 'sent'], $this->row($this->ada));
    }

    #[Test]
    public function aBriefedPersonWithNeitherPushNorANumberIsSentNothingAndKeepsChangedSinceSent(): void
    {
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->signedIn($bisi, 'bisi@example.com', withPush: false);
        $this->assign($this->evening, $bisi);
        $this->briefed($bisi);
        $this->withoutNumber($bisi);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');

        self::assertSame(['notice' => null, 'briefing' => 'changed'], $this->row($bisi));

        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([], Vec\filter(self::service(RecordingPushSender::class)->sent, static fn (array $sent): bool => 'Bisi Ola' === $sent['recipient']->name));
        self::assertSame([], $this->texts());
        self::assertSame(['notice' => null, 'briefing' => 'changed'], $this->row($bisi));
        self::assertSame('none', $this->reach($bisi));
    }

    #[Test]
    public function aBriefedPersonWithEventDayPushSwitchedOffAndNoNumberIsSentNothingAndCountsAsNotInTheApp(): void
    {
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->signedIn($bisi, 'bisi@example.com', withPush: true);
        $account = self::em()->find(StaffMember::class, $bisi)?->getAccount() ?? self::fail('no account');
        self::em()->persist(new NotificationPreference($account, NotificationCategory::EventDay, NotificationChannel::Push, false));
        self::em()->flush();
        $this->assign($this->evening, $bisi);
        $this->briefed($bisi);
        $this->withoutNumber($bisi);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');

        self::assertSame(['notice' => null, 'briefing' => 'changed'], $this->row($bisi));
        self::assertFalse($this->inApp($bisi));
        self::assertTrue($this->inApp($this->ada));

        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([], Vec\filter(self::service(RecordingPushSender::class)->sent, static fn (array $sent): bool => 'Bisi Ola' === $sent['recipient']->name));
        self::assertSame(['notice' => null, 'briefing' => 'changed'], $this->row($bisi));
    }

    #[Test]
    public function aBriefedPersonNeverSignedInWithNoNumberIsSentNothing(): void
    {
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->assign($this->evening, $bisi);
        $this->briefed($bisi);
        $this->withoutNumber($bisi);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');

        self::assertSame(['notice' => null, 'briefing' => 'changed'], $this->row($bisi));
    }

    #[Test]
    public function aRemovalAfterTheBriefingSendsOneLastMessageWithNoLink(): void
    {
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->as($this->owner, 'DELETE', $this->path($this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([['You are no longer on the staff for Owambe on Saturday 6 Mar', [], null]], $this->pushes());
    }

    #[Test]
    public function thePushIsUrgentOnlyWithinTwentyFourHoursOfTheirStart(): void
    {
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');
        self::mockTime(new DateTimeImmutable('2027-03-05T18:00:00Z'));
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->assign($this->evening, $bisi);
        $this->signedIn($bisi, 'bisi@example.com', withPush: true);
        $this->briefed($bisi);
        $this->editTimes($this->evening, '2027-03-06T18:30', '2027-03-06T23:00');
        $this->at('2027-03-05T18:15:00Z');

        $urgency = Vec\map($this->sentApartFromReminders(), static fn (array $sent): array => [$sent['recipient']->name, $sent['notification']->notYetUrgent]);

        self::assertSame(['Ada Obi', true], $urgency[0] ?? null);
        self::assertSame([['Ada Obi', false], ['Bisi Ola', false]], Vec\sort(Vec\slice($urgency, 1)));
    }

    #[Test]
    public function aShiftMovedFromTomorrowToNextWeekIsStillUrgent(): void
    {
        $this->editEvent(['endsAt' => '2027-03-13T02:00']);
        self::mockTime(new DateTimeImmutable('2027-03-05T18:00:00Z'));
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-12T18:00', '2027-03-12T23:00');
        $this->at('2027-03-05T18:15:00Z');

        self::assertSame([false], $this->notYetUrgent());
    }

    #[Test]
    public function aChangeFourDaysOutIsOrdinaryWhenTheirOtherShiftHasStarted(): void
    {
        $this->editEvent(['endsAt' => '2027-03-11T02:00']);
        $later = $this->newShift('2027-03-10T18:00', '2027-03-10T23:00');
        $this->assign($later, $this->ada);
        $this->briefed($this->ada);
        self::mockTime(new DateTimeImmutable('2027-03-06T18:00:00Z'));
        $this->editTimes($later, '2027-03-10T19:00', '2027-03-10T23:00');
        $this->at('2027-03-06T18:15:00Z');

        self::assertSame([true], $this->notYetUrgent());
    }

    #[Test]
    public function aPersonWithNoStartStillToComeIsSentAnOrdinaryPush(): void
    {
        $this->briefed($this->ada);
        self::mockTime(new DateTimeImmutable('2027-03-06T18:00:00Z'));
        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $this->evening . '/people/' . $this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-06T18:15:00Z');

        self::assertSame([true], $this->notYetUrgent());
    }

    #[Test]
    public function aRemovalMoreThanADayAheadIsNotUrgent(): void
    {
        $this->briefed($this->ada);
        $this->as($this->owner, 'DELETE', $this->path($this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([true], $this->notYetUrgent());
    }

    #[Test]
    public function aChangeStillWaitingWhenTheEventIsFinishedNeverGoes(): void
    {
        $this->editEvent(['hosts' => ['Ada and Tunde']]);
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->briefed($this->ada);
        $this->at('2027-03-06T23:50:00Z');
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-07T01:00');
        $this->at('2027-03-07T01:30:00Z');

        self::assertSame([], $this->pushes());
    }

    #[Test]
    public function endPublishesThePrivateRosterEvenWhenNobodyHasBeenBriefed(): void
    {
        $this->live();
        self::mockTime(new DateTimeImmutable('2027-03-06T16:00:00Z'));
        $hub = self::service(RecordingHub::class);
        $hub->published = [];

        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $topic = RealtimeTopic::EventStaff->for($this->eventId);
        $update = $hub->lastOn($topic) ?? self::fail('End did not publish the roster');
        self::assertTrue($update->isPrivate());
        $roster = $this->as($this->owner, 'GET', $this->path(''));
        self::assertSame(200, $this->statusCode());
        self::assertSame($roster, Json\decode($update->getData()));
    }

    #[Test]
    public function theReminderGoesAtTenTheDayBeforeOnlyToThoseWhoseBriefingWent(): void
    {
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->assign($this->evening, $bisi);
        $this->signedIn($bisi, 'bisi@example.com', withPush: true);
        $this->briefed($this->ada);
        $this->at('2027-03-05T08:59:00Z');
        self::assertSame([], $this->reminders());

        $this->at('2027-03-05T09:00:00Z');

        self::assertSame([['Ada Obi', 'Your shift starts Saturday 6 Mar at 18:00 · Owambe', ['Bartender at Harbour Hall.']]], $this->reminders());
    }

    #[Test]
    public function aReminderHeldThroughAPausePastTheShiftsStartLapsesRatherThanGoingLate(): void
    {
        $this->live();
        $this->briefed($this->ada);
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-05T09:00:00Z');
        self::assertSame([], $this->reminders());

        self::mockTime(new DateTimeImmutable('2027-03-06T17:30:00Z'));
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/resume');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-06T17:30:00Z');

        self::assertSame([], $this->reminders());
    }

    #[Test]
    public function twoShiftsStartingOnOneDayGetOneReminderWithTheFirstStart(): void
    {
        $this->editEvent(['endsAt' => '2027-03-08T02:00']);
        $this->assign($this->newShift('2027-03-06T12:00', '2027-03-06T15:00'), $this->ada);
        $this->assign($this->newShift('2027-03-07T18:00', '2027-03-07T23:00'), $this->ada);
        $this->briefed($this->ada);
        $this->at('2027-03-06T09:00:00Z');

        self::assertSame([
            ['Ada Obi', 'Your shift starts Saturday 6 Mar at 12:00 · Owambe', ['Bartender at Harbour Hall.']],
            ['Ada Obi', 'Your shift starts Sunday 7 Mar at 18:00 · Owambe', ['Bartender at Harbour Hall.']],
        ], $this->reminders());
    }

    #[Test]
    public function theCardCountsWhoIsRemindedAndWhoIsLeftOutThenTheSentLineAlone(): void
    {
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->assign($this->evening, $bisi);
        $chidi = $this->person('Chidi Eze', '0803 111 0011');
        $this->assign($this->newShift('2027-03-06T20:00', '2027-03-06T23:00'), $chidi);
        $this->signedIn($chidi, 'chidi@example.com', withPush: false);
        $dayo = $this->person('Dayo Ade', '0803 111 0012');
        $this->assign($this->newShift('2027-03-07T00:00', '2027-03-07T02:00'), $dayo);
        $this->briefed($this->ada);
        $this->briefed($chidi);
        $this->withoutNumber($chidi);

        self::assertSame(
            ['on' => true, 'time' => '10:00', 'next' => ['date' => '2027-03-05', 'count' => 1], 'notBriefed' => 2, 'unreachable' => 1, 'texts' => null, 'sent' => null, 'clockOutTexts' => 2, 'concluded' => null],
            $this->as($this->owner, 'GET', $this->path('reminder')),
        );

        $this->at('2027-03-05T09:00:00Z');
        self::assertSame(['next' => null, 'sent' => ['date' => '2027-03-05', 'count' => 1]], Dict\select_keys($this->as($this->owner, 'GET', $this->path('reminder')), ['next', 'sent']));

        $this->at('2027-03-06T09:30:00Z');

        self::assertSame(['next' => null, 'sent' => ['date' => '2027-03-05', 'count' => 1]], Dict\select_keys($this->as($this->owner, 'GET', $this->path('reminder')), ['next', 'sent']));
    }

    #[Test]
    public function aPersonPushCannotReachIsTextedTheChangeAndOnlyThat(): void
    {
        $this->setCredits(100000);
        $this->briefed($this->ada);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');

        self::assertSame(['push', 'text'], [$this->reach($this->ada), $this->reach($bisi)]);

        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        self::assertSame('waiting', Type\shape(['state' => Type\string()], true)->coerce($this->row($bisi)['notice'])['state']);
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(['Ada Obi'], Vec\map(self::service(RecordingPushSender::class)->sent, static fn (array $sent): string => $sent['recipient']->name), 'push alone for the person with push');
        $texts = $this->texts();
        self::assertSame(['+2348031110010'], Vec\map($texts, static fn (array $one): string => $one['to']), 'never both: the text goes only to whom push cannot reach');
        self::assertStringStartsWith('Ìrè Events: your shift at Owambe on Saturday 6 Mar has changed. Your start time is now 19:00 (was 18:00). Your shift page: ', $texts[0]['body']);
        self::assertSame(['sms'], $this->metered());
        self::assertSame(['briefing'], self::em()->getConnection()->fetchFirstColumn('SELECT line FROM usage_records'), 'under Staff briefing in Usage this period (sc-134121)');
        self::assertSame(['notice' => null, 'briefing' => 'changed'], $this->row($bisi), 'handed over, not yet reported sent');

        $this->report(0, 'sent');

        self::assertSame(['notice' => ['state' => 'told', 'at' => '2027-03-01T11:15:00+01:00', 'channel' => 'text', 'ending' => null], 'briefing' => 'sent'], $this->row($bisi));
    }

    #[Test]
    public function aTextReportedUndeliveredAfterSentPutsChangedSinceSentBackAndTheNextTextCarriesBoth(): void
    {
        $this->setCredits(100000);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');
        $this->report(0, 'sent');
        $this->report(0, 'undelivered', '30003');

        self::assertSame(['notice' => ['state' => 'failed', 'reason' => 'phone_off', 'code' => '30003'], 'briefing' => 'changed'], $this->row($bisi));
        self::assertCount(1, $this->texts(), 'nothing is sent again by itself');

        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T22:00');
        $this->at('2027-03-01T10:30:00Z');

        $texts = $this->texts();
        self::assertCount(2, $texts);
        self::assertStringContainsString('Your start time is now 19:00 (was 18:00). Your end time is now 22:00 (was 23:00).', $texts[1]['body']);
    }

    #[Test]
    public function aCallOffByTextIsToldOnlyOnceTwilioReportsItSentAndNotDeliveredOnceItReportsUndelivered(): void
    {
        $this->setCredits(100000);
        $this->live();
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->at('2027-03-01T10:05:00Z');
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-01T10:05:00Z');

        self::assertCount(1, $this->texts());
        self::assertSame(['notice' => null, 'briefing' => 'sent'], $this->row($bisi), 'handed over, not yet reported sent');

        $this->at('2027-03-01T10:20:00Z');
        $this->report(0, 'sent');

        self::assertSame(['notice' => ['state' => 'told', 'at' => '2027-03-01T11:20:00+01:00', 'channel' => 'text', 'ending' => 'called_off'], 'briefing' => 'sent'], $this->row($bisi), 'told at the report, not the handover');

        $this->report(0, 'undelivered', '30003');

        self::assertSame(['notice' => ['state' => 'failed', 'reason' => 'phone_off', 'code' => '30003'], 'briefing' => 'sent'], $this->row($bisi));
        self::assertCount(1, $this->texts(), 'nothing is sent again by itself');
    }

    #[Test]
    public function aCallOffTextedToOneWithAChangeNotYetToldLeavesChangedSinceSentUntilTwilioReportsIt(): void
    {
        $this->setCredits(0);
        $this->live();
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(['notice' => ['state' => 'failed', 'reason' => 'no_credits', 'code' => null], 'briefing' => 'changed'], $this->row($bisi));

        $this->setCredits(100000);
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-01T10:20:00Z');

        self::assertCount(1, $this->texts());
        self::assertSame(['notice' => null, 'briefing' => 'changed'], $this->row($bisi), 'handed over, not yet reported: the row stays as it was, with nothing under it');

        $this->at('2027-03-01T10:25:00Z');
        $this->report(0, 'sent');

        self::assertSame(['notice' => ['state' => 'told', 'at' => '2027-03-01T11:25:00+01:00', 'channel' => 'text', 'ending' => 'called_off'], 'briefing' => 'sent'], $this->row($bisi));

        $this->report(0, 'undelivered', '30003');

        self::assertSame(['notice' => ['state' => 'failed', 'reason' => 'phone_off', 'code' => '30003'], 'briefing' => 'changed'], $this->row($bisi), 'what they were last told goes back');
        self::assertCount(1, $this->texts(), 'nothing is sent again by itself');
    }

    #[Test]
    public function withNoCreditsLeftTheTextIsNotQueuedAndPushStillGoes(): void
    {
        $this->setCredits(0);
        $this->briefed($this->ada);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([], $this->texts());
        self::assertCount(1, $this->pushes());
        self::assertSame(['notice' => ['state' => 'failed', 'reason' => 'no_credits', 'code' => null], 'briefing' => 'changed'], $this->row($bisi));

        $this->setCredits(100000);
        $this->at('2027-03-01T12:00:00Z');

        self::assertSame([], $this->texts(), 'never queued to go late');
        self::assertSame([], $this->metered());
    }

    #[Test]
    public function aReminderThatCannotGoByTextForWantOfCreditsReadsNotDeliveredAndPushStillGoes(): void
    {
        $this->setCredits(0);
        $this->briefed($this->ada);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->at('2027-03-05T09:00:00Z');

        self::assertSame([], $this->texts());
        self::assertSame(['Ada Obi'], Vec\map($this->reminders(), static fn (array $one): string => $one[0]));
        self::assertSame(['notice' => ['state' => 'failed', 'reason' => 'no_credits', 'code' => null], 'briefing' => 'sent'], $this->row($bisi));

        $this->setCredits(100000);
        $this->at('2027-03-05T12:00:00Z');

        self::assertSame([], $this->texts(), 'never queued to go late');
        self::assertSame([], $this->metered());
    }

    #[Test]
    public function aCallOffThatCannotGoByTextForWantOfCreditsReadsNotDelivered(): void
    {
        $this->live();
        $this->setCredits(0);
        $this->briefed($this->ada);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->at('2027-03-01T10:05:00Z');
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-01T10:05:00Z');

        self::assertSame([], $this->texts());
        self::assertCount(1, $this->pushes());
        self::assertSame(['state' => 'failed', 'reason' => 'no_credits', 'code' => null], $this->row($bisi)['notice']);
    }

    #[Test]
    public function aWhatsAppConsentGivenAsAGuestOnTheSameNumberStillTextsThePersonOnTheStaff(): void
    {
        $this->setCredits(100000);
        $this->guestAgreedToWhatsApp('Bisi Ola', '+2348031110010');
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(['+2348031110010'], Vec\map($this->texts(), static fn (array $one): string => $one['to']));
        self::assertSame([NotificationChannel::Sms->value], self::em()->getConnection()->fetchFirstColumn(
            'SELECT channel FROM notification_deliveries WHERE type = :type AND recipient_id = :entry',
            ['type' => ShiftChangeNotice::NAME, 'entry' => $bisi],
        ));
    }

    #[Test]
    public function aNumberThatStoppedTextsIsSentNothingReadsStoppedAndCountsAsUnreachable(): void
    {
        $this->setCredits(100000);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        self::service(SmsKeywordAnswerer::class)->answer('+2348031110010', 'STOP');

        self::assertSame('stopped', $this->reach($bisi));
        self::assertSame(['next' => null, 'unreachable' => 1, 'texts' => null], Dict\select_keys($this->as($this->owner, 'GET', $this->path('reminder')), ['next', 'unreachable', 'texts']));

        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([], $this->texts());
        self::assertSame([], $this->metered());
        self::assertSame(['notice' => null, 'briefing' => 'changed'], $this->row($bisi));
    }

    #[Test]
    public function outsideTwentyFourHoursATextWaitsForNineAndAnEditWhileHeldGoesInTheSameMessage(): void
    {
        $this->setCredits(100000);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        self::mockTime(new DateTimeImmutable('2027-03-01T20:00:00Z'));
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T20:15:00Z');

        self::assertSame([], $this->texts());
        self::assertSame(['notice' => ['state' => 'quiet', 'goesAt' => '2027-03-02T09:00:00+01:00'], 'briefing' => 'changed'], $this->row($bisi));

        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T22:00');
        $this->at('2027-03-01T20:30:00Z');
        $this->at('2027-03-02T08:00:00Z');

        $texts = $this->texts();
        self::assertCount(1, $texts);
        self::assertStringContainsString('Your start time is now 19:00 (was 18:00). Your end time is now 22:00 (was 23:00).', $texts[0]['body']);
    }

    #[Test]
    public function aNumberPlacedInSeveralZonesIsHeldUntilNineInTheLastOfThemAndItsRowReadsNine(): void
    {
        $this->setCredits(100000);
        $kim = $this->texted('Kim Lee', '0412 345 678', country: 'AU');
        self::mockTime(new DateTimeImmutable('2027-03-01T20:00:00Z'));
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T20:15:00Z');

        self::assertSame(['notice' => ['state' => 'quiet', 'goesAt' => '2027-03-02T09:00:00+06:30'], 'briefing' => 'changed'], $this->row($kim));
    }

    #[Test]
    public function aChangeTextedToAustraliaIsPricedByTheFormulaAndTheReminderCardCountsItsCost(): void
    {
        $this->setCredits(100000);
        $this->withoutNumber($this->ada);
        $this->texted('Jack Murray', '0412 345 678', country: 'AU');
        $card = Type\shape(['texts' => Type\shape(['count' => Type\int(), 'credits' => Type\int()], true)], true)->coerce($this->as($this->owner, 'GET', $this->path('reminder')));
        self::assertSame(1, $card['texts']['count']);
        self::assertSame([0, true], [$card['texts']['credits'] % 10, $card['texts']['credits'] > 0]);
        self::mockTime(new DateTimeImmutable('2027-03-02T03:00:00Z'));
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-02T03:15:00Z');

        self::assertCount(1, $this->texts());
        self::assertSame(['AU', 10], self::em()->getConnection()->fetchNumeric('SELECT country, credits_per_unit FROM usage_records'));
    }

    #[Test]
    #[TestWith(['CU', '+53 5 1234567', 'no_country_price'])]
    #[TestWith(['IS', '+354 611 2345', 'no_reason_given'])]
    public function aChangeToANumberWithNoPriceReadsNotDeliveredAndTheReminderCardCantReachThem(string $country, string $mobile, string $reason): void
    {
        $this->setCredits(100000);
        $yoel = $this->texted('Yoel Cruz', $mobile, country: $country);
        $card = $this->as($this->owner, 'GET', $this->path('reminder'));
        self::assertSame([1, null], [$card['unreachable'] ?? null, $card['texts'] ?? null]);

        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-02T14:15:00Z');
        $this->at('2027-03-03T14:15:00Z');

        self::assertSame(['notice' => ['state' => 'failed', 'reason' => $reason, 'code' => null], 'briefing' => 'changed'], $this->row($yoel));
        self::assertSame([], $this->texts());
        self::assertSame([], $this->metered());
        self::assertSame(0, self::em()->getConnection()->fetchOne('SELECT credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)', [$this->organisation->getId()->toRfc4122()]));
    }

    #[Test]
    public function withinTwentyFourHoursOfTheStartATextIgnoresQuietHours(): void
    {
        $this->setCredits(100000);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        self::mockTime(new DateTimeImmutable('2027-03-05T21:00:00Z'));
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-05T21:15:00Z');

        self::assertCount(1, Vec\filter($this->texts(), static fn (array $one): bool => Str\contains($one['body'], 'has changed')));
    }

    #[Test]
    public function anEditWhileHeldThatBringsTheStartWithinTwentyFourHoursSendsItFifteenMinutesLater(): void
    {
        $this->setCredits(100000);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        self::mockTime(new DateTimeImmutable('2027-03-04T20:00:00Z'));
        $this->editTimes($this->evening, '2027-03-06T18:00', '2027-03-06T22:00');
        $this->at('2027-03-04T20:15:00Z');
        self::assertSame('quiet', Type\shape(['state' => Type\string()], true)->coerce($this->row($bisi)['notice'])['state']);

        self::mockTime(new DateTimeImmutable('2027-03-04T21:00:00Z'));
        $this->editTimes($this->evening, '2027-03-05T18:00', '2027-03-05T22:00');
        $this->at('2027-03-04T21:14:00Z');
        self::assertSame([], $this->texts());
        $this->at('2027-03-04T21:15:00Z');

        self::assertCount(1, $this->texts());
    }

    #[Test]
    public function aCallOffByTextKeepsQuietHoursOutsideTwentyFourHours(): void
    {
        $this->setCredits(100000);
        $this->live();
        $this->texted('Bisi Ola', '0803 111 0010');
        self::mockTime(new DateTimeImmutable('2027-03-01T20:00:00Z'));
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-01T20:00:00Z');

        self::assertSame([], $this->texts());

        $this->at('2027-03-02T08:00:00Z');

        self::assertSame(['Ìrè Events: Owambe on Saturday 6 Mar will not go ahead, so your shift is called off. You do not need to come.'], Vec\map($this->texts(), static fn (array $one): string => Str\before($one['body'], "\n") ?? $one['body']));
    }

    #[Test]
    public function aPushRefusedAsUnregisteredGoesByTextInsteadAndAnyOtherRefusalSendsNone(): void
    {
        $this->setCredits(100000);
        $this->briefed($this->ada);
        self::em()->getConnection()->executeStatement("UPDATE staff_members SET mobile = '+2348031110009' WHERE id = :id", ['id' => $this->ada]);
        $pushes = self::service(RecordingPushSender::class);
        $pushes->refusing = static function (): Throwable {
            self::em()->getConnection()->executeStatement('DELETE FROM push_targets');

            return new Unreachable('Every device it was registered on has gone.');
        };
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(['+2348031110009'], Vec\map($this->texts(), static fn (array $one): string => $one['to']));
    }

    #[Test]
    public function aPushRefusedForAnotherReasonSendsNoText(): void
    {
        $this->setCredits(100000);
        $this->briefed($this->ada);
        self::em()->getConnection()->executeStatement("UPDATE staff_members SET mobile = '+2348031110009' WHERE id = :id", ['id' => $this->ada]);
        self::service(RecordingPushSender::class)->refusing = static fn (): Throwable => new RuntimeException('The push service is down.');
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');
        $this->at('2027-03-02T10:15:00Z');

        self::assertSame([], $this->texts());
    }

    #[Test]
    public function aTextNamesThreeShiftLinesAndCountsTheRest(): void
    {
        $this->setCredits(100000);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        foreach (['2027-03-06T12:00', '2027-03-07T12:00', '2027-03-07T15:00', '2027-03-07T19:00'] as $start) {
            $this->assign($this->newShift($start, Str\replace($start, ':00', ':30')), $bisi);
        }
        $this->at('2027-03-01T10:15:00Z');

        $body = $this->texts()[0]['body'] ?? self::fail('no text');
        self::assertStringStartsWith('Ìrè Events: your shifts at Owambe have changed.', $body);
        self::assertCount(4, Str\split($body, 'You now have a shift from'));
        self::assertStringContainsString('1 more change is on your shift page.', $body);
    }

    #[Test]
    public function aRemovalIsTextedToOneWithoutPushAndNothingAfterIt(): void
    {
        $this->setCredits(100000);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->as($this->owner, 'DELETE', $this->path($bisi));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-01T10:15:00Z');
        $this->at('2027-03-05T09:00:00Z');

        self::assertSame(['Ìrè Events: you are no longer on the staff for Owambe on Saturday 6 Mar.'], Vec\map($this->texts(), static fn (array $one): string => Str\before($one['body'], "\n") ?? $one['body']));
        self::assertSame(
            [['mobile' => null, 'name' => '']],
            Vec\map(
                self::em()->getConnection()->fetchFirstColumn("SELECT audience -> 'conditions' FROM scheduled_notifications WHERE type = :type", ['type' => StaffRemovedNotice::NAME]),
                static fn (mixed $conditions): array => Dict\select_keys(Type\dict(Type\string(), Type\mixed())->coerce(Json\decode(Type\string()->coerce($conditions))), ['mobile', 'name']),
            ),
            'the number and name go once nothing of the removal is left to send',
        );
    }

    #[Test]
    public function theCardCountsTextsInItsNextLineAndPricesThem(): void
    {
        $this->setCredits(100000);
        $this->briefed($this->ada);
        $this->texted('Bisi Ola', '0803 111 0010');
        $this->texted('Chidi Eze', '0803 111 0011', $this->newShift('2027-03-06T20:00', '2027-03-06T23:00'));
        $card = $this->as($this->owner, 'GET', $this->path('reminder'));
        $texts = Type\shape(['count' => Type\int(), 'credits' => Type\int(), 'short' => Type\int()])->coerce($card['texts'] ?? null);

        self::assertSame(['date' => '2027-03-05', 'count' => 3], $card['next'] ?? null, 'push and text alike');
        self::assertSame([2, 0], [$texts['count'], $texts['short']], 'push is never counted');
        self::assertGreaterThan(0, $texts['credits']);

        $this->setCredits(Math\div($texts['credits'], 2) + 1);
        self::assertSame(['count' => 2, 'short' => 1], Dict\select_keys(Type\dict(Type\string(), Type\int())->coerce($this->as($this->owner, 'GET', $this->path('reminder'))['texts'] ?? null), ['count', 'short']));

        $this->setCredits(0);
        self::assertSame(['count' => 2, 'short' => 2], Dict\select_keys(Type\dict(Type\string(), Type\int())->coerce($this->as($this->owner, 'GET', $this->path('reminder'))['texts'] ?? null), ['count', 'short']));
    }

    #[Test]
    public function theReminderGoesByTextToWhomPushCannotReach(): void
    {
        $this->setCredits(100000);
        $this->briefed($this->ada);
        $this->texted('Bisi Ola', '0803 111 0010');
        $this->at('2027-03-05T09:00:00Z');

        self::assertSame(['Ada Obi'], Vec\map($this->reminders(), static fn (array $one): string => $one[0]));
        $texts = $this->texts();
        self::assertSame(['+2348031110010'], Vec\map($texts, static fn (array $one): string => $one['to']));
        self::assertStringStartsWith('Ìrè Events: your shift at Owambe starts on Saturday 6 Mar at 18:00, at Harbour Hall. Job: Bartender. Your shift page: ', $texts[0]['body']);
        self::assertSame(['sent' => ['date' => '2027-03-05', 'count' => 2], 'texts' => null], Dict\select_keys($this->as($this->owner, 'GET', $this->path('reminder')), ['sent', 'texts']));
    }

    #[Test]
    public function theSwitchOffSendsNoReminderAndIsRefusedOnceFinished(): void
    {
        $this->live();
        $this->briefed($this->ada);
        $this->as($this->owner, 'PUT', $this->path('reminder'), ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-05T09:00:00Z');
        self::assertSame([], $this->reminders());

        $this->at('2027-03-07T03:00:00Z');
        $this->as($this->owner, 'PUT', $this->path('reminder'), ['on' => true]);

        self::assertSame([409, 'event_concluded'], [$this->statusCode(), Str\after_last((string) ($this->last()['type'] ?? ''), '/')]);
        self::assertSame(['on' => false, 'next' => null, 'sent' => null, 'concluded' => 'ended'], Dict\select_keys($this->as($this->owner, 'GET', $this->path('reminder')), ['on', 'next', 'sent', 'concluded']));
    }

    #[Test]
    public function aCallOffIsSentAtOnceInPlaceOfAChangeWaitingAndNothingGoesAfterIt(): void
    {
        $this->live();
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-01T10:00:00Z');

        self::assertSame([['Your shift is called off · Owambe', ['The event on Saturday 6 Mar will not go ahead. You do not need to come.'], '/app/events/' . $this->eventId . '/my-night']], $this->pushes());
        self::assertSame('called_off', Type\shape(['ending' => Type\string()], true)->coerce($this->row($this->ada)['notice'])['ending']);
        self::assertSame('sent', $this->row($this->ada)['briefing']);

        $this->editTimes($this->evening, '2027-03-06T20:00', '2027-03-06T23:00');
        $this->at('2027-03-05T09:00:00Z');

        self::assertCount(1, $this->pushes());
        self::assertSame('sent', $this->row($this->ada)['briefing']);
        self::assertSame([], $this->reminders());
        self::assertSame('called_off', $this->as($this->owner, 'GET', $this->path('reminder'))['concluded'] ?? null);
    }

    #[Test]
    public function endNowTellsOnlyThoseWithAShiftStillToStart(): void
    {
        $late = $this->newShift('2027-03-06T22:00', '2027-03-07T02:00');
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->assign($late, $bisi);
        $this->signedIn($bisi, 'bisi@example.com', withPush: true);
        $this->live();
        $this->briefed($this->ada);
        $this->briefed($bisi);
        self::mockTime(new DateTimeImmutable('2027-03-06T19:00:00Z'));
        $this->editTimes($late, '2027-03-06T22:30', '2027-03-07T02:00');
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-06T19:00:00Z');
        $this->at('2027-03-06T19:15:00Z');

        self::assertSame(
            [['Bisi Ola', 'The event has ended · Owambe', ['It ended before your shift, so you do not need to come.']]],
            Vec\map($this->sentApartFromReminders(), static fn (array $sent): array => [$sent['recipient']->name, $sent['notification']->subject, $sent['notification']->lines]),
        );
        self::assertSame('ended', Type\shape(['ending' => Type\string()], true)->coerce($this->row($bisi)['notice'])['ending']);
    }

    #[Test]
    public function aRemovalJustBeforeACallOffIsStillSent(): void
    {
        $this->live();
        $this->briefed($this->ada);
        $this->as($this->owner, 'DELETE', $this->path($this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([['You are no longer on the staff for Owambe on Saturday 6 Mar', [], null]], $this->pushes());
    }

    #[Test]
    public function noBriefingIsMarkedSentOnceTheEventIsFinished(): void
    {
        $this->live();
        $this->as($this->owner, 'POST', $this->path($this->ada . '/briefing/link'));
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        $this->as($this->owner, 'POST', $this->path($this->ada . '/briefing/sent'));

        self::assertSame([409, 'event_concluded'], [$this->statusCode(), Str\after_last((string) ($this->last()['type'] ?? ''), '/')]);
        self::assertSame('none', $this->row($this->ada)['briefing']);
    }

    #[Test]
    public function noBriefingLinkIsCopiedOnceTheEventIsFinished(): void
    {
        $this->live();
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        $before = $this->as($this->owner, 'GET', $this->path(''))['staff'] ?? null;
        $this->as($this->owner, 'POST', $this->path($this->ada . '/briefing/link'));

        self::assertSame([409, 'event_concluded'], [$this->statusCode(), Str\after_last((string) ($this->last()['type'] ?? ''), '/')]);
        self::assertSame($before, $this->as($this->owner, 'GET', $this->path(''))['staff'] ?? null);
        self::assertSame(0, self::service(StaffLinkTokenRepository::class)->count([]));
    }

    #[Test]
    public function onceFinishedNoChangeMovesARowsBriefingStateOrItsToldLine(): void
    {
        $this->live();
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');
        $kept = $this->row($this->ada);
        self::assertSame('sent', $kept['briefing']);
        self::mockTime(new DateTimeImmutable('2027-03-07T03:00:00Z'));

        $this->editTimes($this->evening, '2027-03-06T20:00', '2027-03-06T23:00');
        self::assertSame($kept, $this->row($this->ada));

        $this->editEvent(['venue' => ['name' => 'Eko Hotel', 'address' => null]]);
        self::assertSame($kept, $this->row($this->ada));

        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $this->evening . '/people/' . $this->ada));
        self::assertSame($kept, $this->row($this->ada));
    }

    #[Test]
    public function aRowChangedBeforeTheEventFinishedKeepsItEvenWhenTheChangeIsPutBack(): void
    {
        $this->live();
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->assign($this->evening, $bisi);
        $this->briefed($bisi);
        $this->editTimes($this->evening, '2027-03-06T19:00', '2027-03-06T23:00');
        self::assertSame('changed', $this->row($bisi)['briefing']);
        self::mockTime(new DateTimeImmutable('2027-03-07T03:00:00Z'));

        $this->editTimes($this->evening, '2027-03-06T18:00', '2027-03-06T23:00');

        self::assertSame('changed', $this->row($bisi)['briefing']);
    }

    #[Test]
    public function aMoveToAnotherShiftAtTheSameHoursSendsNothingAndLeavesTheRowSent(): void
    {
        $sunday = $this->newShift('2027-03-07T12:00', '2027-03-07T18:00');
        $double = $this->newShift('2027-03-07T12:00', '2027-03-07T18:00', $this->jobId, 1);
        $this->assign($sunday, $this->ada);
        $this->briefed($this->ada);

        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $sunday . '/people/' . $this->ada));
        $this->assign($double, $this->ada);

        self::assertSame(['notice' => null, 'briefing' => 'sent'], $this->row($this->ada));
        $this->at('2027-03-01T10:15:00Z');
        self::assertSame([], $this->pushes());
    }

    #[Test]
    public function aJobChangeOnTwoShiftsToTheSameHoursSendsTheJobLineAlone(): void
    {
        $sunday = $this->newShift('2027-03-07T12:00', '2027-03-07T18:00');
        $this->assign($sunday, $this->ada);
        $this->briefed($this->ada);
        $mixologist = $this->newJob('Mixologist');

        foreach ([$this->evening, $sunday] as $shift) {
            $this->as($this->owner, 'DELETE', $this->path('shifts/' . $shift . '/people/' . $this->ada));
        }

        $this->as($this->owner, 'PUT', $this->path($this->ada), ['fullName' => 'Ada Obi', 'job' => $mixologist, 'mobile' => ['countryCode' => 'NG', 'number' => '0803 111 0009']]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->assign($this->newShift('2027-03-06T18:00', '2027-03-06T23:00', $mixologist), $this->ada);
        $this->assign($this->newShift('2027-03-07T12:00', '2027-03-07T18:00', $mixologist), $this->ada);
        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(['Your job is now Mixologist (was Bartender).'], $this->pushes()[0][1] ?? null);
    }

    #[Test]
    public function aShiftSwappedForOneAtTheSameHoursThenRetimedIsToldAsThatShiftsNewTimes(): void
    {
        $sunday = $this->newShift('2027-03-07T12:00', '2027-03-07T18:00');
        $this->assign($sunday, $this->ada);
        $this->briefed($this->ada);
        $double = $this->newShift('2027-03-06T18:00', '2027-03-06T23:00', $this->jobId, 1);
        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $this->evening . '/people/' . $this->ada));
        $this->assign($double, $this->ada);

        $this->editTimes($double, '2027-03-06T19:00', '2027-03-06T23:00');
        $this->at('2027-03-01T10:15:00Z');

        $lines = $this->pushes()[0][1] ?? [];
        self::assertCount(1, $lines, Json\encode($lines));
        self::assertStringContainsString('19:00', $lines[0]);
        self::assertStringContainsString('18:00', $lines[0]);
    }

    #[Test]
    public function aLiveEventIsDeletedOnlyOnceFinishedAfterABriefingWent(): void
    {
        $this->live();
        $this->briefed($this->ada);

        self::assertSame('staffBriefed', $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/deletion')['deleteRefusedBecause'] ?? null);
        $this->as($this->owner, 'DELETE', '/api/events/' . $this->eventId, ['name' => 'Owambe']);
        self::assertSame([409, 'event_call_off_first'], [$this->statusCode(), Str\after_last((string) ($this->last()['type'] ?? ''), '/')]);
    }

    #[Test]
    public function aBriefedDraftIsStillDeleted(): void
    {
        $this->briefed($this->ada);
        $this->as($this->owner, 'DELETE', '/api/events/' . $this->eventId, ['name' => 'Owambe']);

        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /**
     * @param array<string, mixed>        $edit
     * @param array{0: string, 1: string} $moved     the evening shift's times after
     * @param array{0: string, 1: string} $overnight those of a shift over midnight
     */
    #[Test]
    #[DataProvider('savedStarts')]
    public function theShiftsMoveByTheDaysTheStartMoves(array $edit, array $moved, array $overnight): void
    {
        $night = $this->newShift('2027-03-06T22:00', '2027-03-07T02:00');
        $this->editEvent($edit);

        self::assertSame($moved, $this->timesOf($this->evening));
        self::assertSame($overnight, $this->timesOf($night));
    }

    /** @return iterable<string, array{array<string, mixed>, array{string, string}, array{string, string}}> */
    public static function savedStarts(): iterable
    {
        $stayed = [['2027-03-06T18:00', '2027-03-06T23:00'], ['2027-03-06T22:00', '2027-03-07T02:00']];

        yield 'a day later' => [
            ['startsAt' => '2027-03-07T16:00', 'endsAt' => '2027-03-08T02:00'],
            ['2027-03-07T18:00', '2027-03-07T23:00'],
            ['2027-03-07T22:00', '2027-03-08T02:00'],
        ];
        yield 'a day earlier' => [
            ['startsAt' => '2027-03-05T16:00'],
            ['2027-03-05T18:00', '2027-03-05T23:00'],
            ['2027-03-05T22:00', '2027-03-06T02:00'],
        ];
        yield 'a later time on the same day' => [['startsAt' => '2027-03-06T20:00'], ...$stayed];
        yield 'the end alone' => [['endsAt' => '2027-03-09T02:00'], ...$stayed];
        yield 'the time zone alone' => [['timeZone' => 'Pacific/Auckland'], ...$stayed];
        yield 'the venue and the reply-by day' => [['venue' => ['name' => 'Eko Hotel'], 'replyBy' => '2027-03-04'], ...$stayed];
    }

    #[Test]
    public function aStartMovedAcrossMidnightMovesTheShiftsOneDay(): void
    {
        $this->editEvent(['startsAt' => '2027-03-06T23:30']);
        $this->editEvent(['startsAt' => '2027-03-07T09:00', 'endsAt' => '2027-03-07T20:00']);

        self::assertSame(['2027-03-07T18:00', '2027-03-07T23:00'], $this->timesOf($this->evening));
    }

    #[Test]
    public function aShiftAlreadyStartedStaysAndOneItNowOverlapsIsSavedWithItsPeople(): void
    {
        $started = $this->newShift('2027-03-01T09:00', '2027-03-01T23:00');
        $next = $this->newShift('2027-03-02T18:00', '2027-03-02T23:00');
        $this->assign($started, $this->ada);
        $this->assign($next, $this->ada);

        $this->editEvent(['startsAt' => '2027-03-05T16:00']);

        self::assertSame(['2027-03-01T09:00', '2027-03-01T23:00'], $this->timesOf($started));
        self::assertSame(['2027-03-01T18:00', '2027-03-01T23:00'], $this->timesOf($next));
        self::assertSame([$this->ada], Vec\map($this->shiftEntity($next)->getPeople(), static fn (StaffMember $one): string => $one->getId()->toRfc4122()));
    }

    #[Test]
    #[TestWith([false])]
    #[TestWith([true])]
    public function aShiftNotYetStartedThatSomeoneClockedInOnStays(bool $corrected): void
    {
        $soon = $this->newShift('2027-03-01T11:30', '2027-03-01T15:00');
        $this->assign($soon, $this->ada);
        $shift = $this->shiftEntity($soon);
        $attendance = new ShiftAttendance($shift, $shift->getPeople()[0]);
        $at = new DateTimeImmutable('2027-03-01T10:00:00Z');

        if ($corrected) {
            $attendance->correctIn($at, 'Ifeoma Nduka', $at);
        } else {
            $attendance->clockIn($at);
        }

        self::em()->persist($attendance);
        self::em()->flush();

        $this->editEvent(['startsAt' => '2027-03-07T16:00', 'endsAt' => '2027-03-08T02:00']);

        self::assertSame(['2027-03-01T11:30', '2027-03-01T15:00'], $this->timesOf($soon));
        self::assertSame(['2027-03-07T18:00', '2027-03-07T23:00'], $this->timesOf($this->evening));
    }

    #[Test]
    public function aShiftMovedPastTheEventsNewEndKeepsItsPeopleCountAndJob(): void
    {
        $late = $this->newShift('2027-03-09T12:00', '2027-03-09T18:00');
        $this->assign($late, $this->ada);

        $this->editEvent(['startsAt' => '2027-03-07T16:00', 'endsAt' => '2027-03-08T02:00']);

        $shift = $this->shiftEntity($late);
        self::assertSame(['2027-03-10T12:00', '2027-03-10T18:00'], $this->timesOf($late));
        self::assertSame(
            [[$this->ada], 2, $this->jobId],
            [Vec\map($shift->getPeople(), static fn (StaffMember $one): string => $one->getId()->toRfc4122()), $shift->getNeeded(), $shift->getJob()->getId()->toRfc4122()],
        );
    }

    #[Test]
    public function aMovedShiftIsToldInOneMessageWithTheDateAsTheRosterShowsItWaiting(): void
    {
        $this->briefed($this->ada);
        $this->editEvent(['startsAt' => '2027-03-07T16:00', 'endsAt' => '2027-03-08T02:00']);

        self::assertSame([['date', null, false], ['start_time', null, false], ['end_time', null, false]], $this->waitingLines($this->ada));
        self::assertSame('changed', $this->row($this->ada)['briefing']);

        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([['Your shift has changed · Owambe', [
            'The date is now Sunday 7 Mar (was Saturday 6 Mar).',
            'Your start time is now Sunday 18:00 (was Saturday 18:00).',
            'Your end time is now Sunday 23:00 (was Saturday 23:00).',
        ], '/app/events/' . $this->eventId . '/my-night']], $this->pushes());
        self::assertSame('sent', $this->row($this->ada)['briefing']);
    }

    #[Test]
    public function aMovedShiftOverMidnightKeepsTheWeekdayOnItsOldEnd(): void
    {
        $this->editTimes($this->evening, '2027-03-06T22:00', '2027-03-07T02:00');
        $this->briefed($this->ada);
        $this->editEvent(['startsAt' => '2027-03-07T16:00', 'endsAt' => '2027-03-08T02:00']);

        self::assertSame([['date', null, false], ['start_time', null, false], ['end_time', null, false]], $this->waitingLines($this->ada));

        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([
            'The date is now Sunday 7 Mar (was Saturday 6 Mar).',
            'Your start time is now Sunday 22:00 (was Saturday 22:00).',
            'Your end time is now Monday 02:00 (was Sunday 02:00).',
        ], $this->pushes()[0][1]);
    }

    #[Test]
    public function aShiftMovedToAnotherDayWithEditTimesNamesItsNewDay(): void
    {
        $this->briefed($this->ada);
        $this->editTimes($this->evening, '2027-03-07T18:00', '2027-03-07T23:00');

        self::assertSame([['start_time', null, false], ['end_time', null, false]], $this->waitingLines($this->ada));

        $this->at('2027-03-01T10:15:00Z');

        self::assertSame(
            ['Your start time is now Sunday 18:00 (was Saturday 18:00).', 'Your end time is now Sunday 23:00 (was Saturday 23:00).'],
            $this->pushes()[0][1],
        );
    }

    #[Test]
    public function aMoveOfSevenDaysGivesEachWeekdayItsDate(): void
    {
        $this->briefed($this->ada);
        $this->editEvent(['startsAt' => '2027-03-13T16:00', 'endsAt' => '2027-03-14T02:00']);

        self::assertSame([['date', null, false], ['start_time', null, true], ['end_time', null, true]], $this->waitingLines($this->ada));

        $this->at('2027-03-01T10:15:00Z');

        self::assertSame([
            'The date is now Saturday 13 Mar (was Saturday 6 Mar).',
            'Your start time is now Saturday 13 Mar, 18:00 (was Saturday 6 Mar, 18:00).',
            'Your end time is now Saturday 13 Mar, 23:00 (was Saturday 6 Mar, 23:00).',
        ], $this->pushes()[0][1]);
    }

    #[Test]
    public function theReminderFollowsTheMovedShift(): void
    {
        $this->live();
        $this->briefed($this->ada);
        $this->editEvent(['startsAt' => '2027-03-07T16:00', 'endsAt' => '2027-03-08T02:00']);

        self::assertSame('2027-03-06', Type\shape(['next' => Type\shape(['date' => Type\string()], true)], true)->coerce($this->as($this->owner, 'GET', $this->path('reminder')))['next']['date']);

        $this->at('2027-03-05T09:00:00Z');
        self::assertSame([], $this->reminders());

        $this->at('2027-03-06T09:00:00Z');
        self::assertCount(1, $this->reminders());
    }

    /** @return list<array{string, ?string, bool}> each Waiting line's kind, the day a time need not name, and whether its weekdays are dated */
    private function waitingLines(string $staffId): array
    {
        $notice = Type\shape(['changes' => Type\vec(Type\shape(['kind' => Type\string(), 'on' => Type\nullable(Type\string()), 'dated' => Type\bool()], true))], true)->coerce($this->row($staffId)['notice']);

        return Vec\map($notice['changes'], static fn (array $change): array => [$change['kind'], $change['on'], $change['dated']]);
    }

    private function shiftEntity(string $shiftId): StaffShift
    {
        self::em()->clear();

        return self::em()->find(StaffShift::class, $shiftId) ?? self::fail('no shift ' . $shiftId);
    }

    /** @return array{string, string} */
    private function timesOf(string $shiftId): array
    {
        $shift = $this->shiftEntity($shiftId);

        return [$shift->getStartsAt()->format('Y-m-d\TH:i'), $shift->getEndsAt()->format('Y-m-d\TH:i')];
    }

    private function live(): void
    {
        $this->editEvent(['hosts' => ['Ada and Tunde']]);
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @return list<array{0: string, 1: string, 2: list<string>}> */
    private function reminders(): array
    {
        return Vec\map(
            Vec\filter(self::service(RecordingPushSender::class)->sent, static fn (array $sent): bool => Str\starts_with($sent['notification']->subject, 'Your shift starts')),
            static fn (array $sent): array => [$sent['recipient']->name, $sent['notification']->subject, $sent['notification']->lines],
        );
    }

    private function briefed(string $staffId): void
    {
        $this->copiedLink($staffId);
        $this->markedSent($staffId);
    }

    /** @return string the token of the link Copy link gives */
    private function copiedLink(string $staffId): string
    {
        $this->as($this->owner, 'POST', $this->path($staffId . '/briefing/link'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return Str\after_last(Type\string()->coerce($this->last()['url'] ?? null), '/w/') ?? self::fail('no link in ' . Json\encode($this->last()));
    }

    private function markedSent(string $staffId): void
    {
        $this->as($this->owner, 'POST', $this->path($staffId . '/briefing/sent'));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** The person opens their link, as the page reports once it is visible, signed in or not. */
    private function opened(#[SensitiveParameter] string $token): void
    {
        $this->client->request('POST', '/api/staff-links/opened', server: ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT_LANGUAGE' => 'en'], content: Json\encode(['token' => $token]));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** With push, they are signed in to the app with notifications allowed: a live session holding an Expo target. */
    private function signedIn(string $staffId, string $address, bool $withPush): void
    {
        $account = $this->account($address, 'Staff ' . $address);
        $entry = self::em()->find(StaffMember::class, $staffId) ?? self::fail('nobody ' . $staffId);
        $entry->linkAccount(self::em()->find(User::class, $account->getId()));
        self::em()->flush();

        if ($withPush) {
            $session = self::service(TokenIssuer::class)->issueFor($account)->sessionId;
            self::em()->flush();
            self::em()->getConnection()->executeStatement("UPDATE refresh_tokens SET expires_at = '2027-04-01' WHERE chain_id = :chain", ['chain' => $session->toRfc4122()]);
            self::service(PushTargets::class)->register($account->getId(), $session, PushTargetKind::Expo, 'ExponentPushToken[' . $address . ']');
        }
    }

    private function editTimes(string $shiftId, string $from, string $to): void
    {
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $shiftId), ['startsAt' => $from, 'endsAt' => $to, 'needed' => 2]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** @param array<string, mixed> $fields */
    private function editEvent(array $fields): void
    {
        $this->client->request('GET', '/api/events/' . $this->eventId, server: $this->headers());
        $tag = (string) $this->client->getResponse()->headers->get('ETag');
        $this->client->request('PATCH', '/api/events/' . $this->eventId, server: [...$this->headers(), 'HTTP_IF_MATCH' => $tag, 'CONTENT_TYPE' => 'application/merge-patch+json'], content: Json\encode($fields));
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /** The worker runs every step due by now, then each push it sent is read as its title, its lines and where it opens. */
    private function at(string $instant): void
    {
        self::mockTime(new DateTimeImmutable($instant));

        do {
            $stepped = self::service(NotificationWorker::class)->step();
        } while ($stepped);
    }

    /** @return list<array{0: string, 1: list<string>, 2: ?string}> */
    private function pushes(): array
    {
        return Vec\map($this->sentApartFromReminders(), static fn (array $sent): array => [$sent['notification']->subject, $sent['notification']->lines, $sent['notification']->place]);
    }

    /** @return list<bool> */
    private function notYetUrgent(): array
    {
        return Vec\map($this->sentApartFromReminders(), static fn (array $sent): bool => $sent['notification']->notYetUrgent);
    }

    /** @return list<array{delivery: string, recipient: Recipient, category: NotificationCategory, notification: RenderedNotification, collapseKey: ?string}> */
    private function sentApartFromReminders(): array
    {
        return Vec\filter(self::service(RecordingPushSender::class)->sent, static fn (array $sent): bool => !Str\starts_with($sent['notification']->subject, 'Your shift starts'));
    }

    /** @return array{notice: mixed, briefing: string} */
    private function row(string $staffId): array
    {
        $staff = Type\vec(Type\shape(['id' => Type\string(), 'notice' => Type\mixed(), 'briefing' => Type\string()], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['staff'] ?? null);
        $row = Iter\search($staff, static fn (array $one): bool => $one['id'] === $staffId) ?? self::fail('nobody ' . $staffId);

        return ['notice' => $row['notice'], 'briefing' => $row['briefing']];
    }

    private function withoutNumber(string $staffId): void
    {
        self::em()->getConnection()->executeStatement('UPDATE staff_members SET mobile = NULL WHERE id = :id', ['id' => $staffId]);
        self::em()->clear();
    }

    private function reach(string $staffId): string
    {
        $staff = Type\vec(Type\shape(['id' => Type\string(), 'noticeReach' => Type\string()], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['staff'] ?? null);

        return (Iter\search($staff, static fn (array $one): bool => $one['id'] === $staffId) ?? self::fail('nobody ' . $staffId))['noticeReach'];
    }

    /** @return list<array{to: string, body: string}> */
    private function texts(): array
    {
        return Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): array => ['to' => $one['to'], 'body' => $one['body']]);
    }

    private function report(int $nth, string $status, ?string $code = null): void
    {
        self::service(SmsStatusWebhook::class)->receive('SM' . Str\pad_left((string) ($nth + 1), 32, '0'), $status, $code);
        self::em()->clear();
    }

    private function setCredits(int $credits): void
    {
        self::em()->getConnection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    /** @return list<string> the kinds the meter recorded for the event's organisation */
    private function metered(): array
    {
        return Type\vec(Type\string())->coerce(self::em()->getConnection()->fetchFirstColumn(
            'SELECT kind FROM usage_records WHERE organisation_id = ? ORDER BY occurred_at',
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    private function guestAgreedToWhatsApp(string $name, string $mobile): void
    {
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => 'bisi@example.com']);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $id = Type\shape(['id' => Type\string()], true)->coerce($this->last()['guest'] ?? null)['id'];
        self::em()->clear();
        $guest = self::em()->find(Guest::class, $id) ?? self::fail('no guest');
        $guest->setMobile($mobile);
        self::em()->flush();
        self::service(WhatsAppConsents::class)->byHost($guest, self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), WhatsAppConsentHow::InPerson);
        self::em()->clear();
    }

    /** A person not signed in to the app, with a number and their briefing gone. */
    private function texted(string $name, string $mobile, ?string $shiftId = null, string $country = 'NG'): string
    {
        $one = $this->person($name, $mobile, $country);
        $this->assign($shiftId ?? $this->evening, $one);
        $this->briefed($one);

        return $one;
    }

    private function inApp(string $staffId): bool
    {
        $staff = Type\vec(Type\shape(['id' => Type\string(), 'inApp' => Type\bool()], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['staff'] ?? null);

        return (Iter\search($staff, static fn (array $one): bool => $one['id'] === $staffId) ?? self::fail('nobody ' . $staffId))['inApp'];
    }

    private function assign(string $shiftId, string $staffId): void
    {
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $shiftId . '/people/' . $staffId));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
    }

    private function person(string $name, ?string $mobile, string $country = 'NG'): string
    {
        $this->as($this->owner, 'POST', $this->path(''), ['fullName' => $name, 'job' => $this->jobId, ...(null === $mobile ? [] : ['mobile' => ['countryCode' => $country, 'number' => $mobile]])]);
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

    private function newShift(string $from, string $to, ?string $jobId = null, int $needed = 2): string
    {
        $known = $this->shiftIds();
        $this->as($this->owner, 'POST', $this->path('shifts'), ['job' => $jobId ?? $this->jobId, 'startsAt' => $from, 'endsAt' => $to, 'needed' => $needed]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $shifts = Type\vec(Type\shape(['id' => Type\string(), 'startsAt' => Type\string()], true))->coerce($this->last()['shifts'] ?? null);

        return (Iter\search($shifts, static fn (array $shift): bool => Str\starts_with($shift['startsAt'], $from) && !Iter\contains($known, $shift['id'])) ?? self::fail('no shift at ' . $from))['id'];
    }

    /** @return list<string> */
    private function shiftIds(): array
    {
        $shifts = Type\vec(Type\shape(['id' => Type\string()], true))->coerce($this->as($this->owner, 'GET', $this->path(''))['shifts'] ?? null);

        return Vec\map($shifts, static fn (array $shift): string => $shift['id']);
    }

    private function newEvent(): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', [
            'name' => 'Owambe',
            'type' => 'wedding',
            'startsAt' => '2027-03-06T16:00',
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

    /** @return array<string, string> */
    private function headers(): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');

        return ['HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who), 'HTTP_ACCEPT_LANGUAGE' => 'en'];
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
