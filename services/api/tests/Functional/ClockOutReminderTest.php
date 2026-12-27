<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Messaging\Exception\Unreachable;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\PushTargets;
use App\Domain\Messaging\Sms\SmsKeywordAnswerer;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\Staff\ShiftNotice\ClockOutReminderNotice;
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
use App\Enum\WhatsAppConsentHow;
use App\Repository\ShiftAttendanceRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingPushSender;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\RefundsCreditPacks;
use DateTimeImmutable;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use RuntimeException;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Throwable;

/** The end-of-shift reminder (sc-12923). The event is in Lagos, an hour ahead of UTC: the evening shift ends at 23:00 there, 22:00Z, and its reminder is due at 22:15Z. */
final class ClockOutReminderTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use RefundsCreditPacks;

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
    public function oneStillClockedInFifteenMinutesAfterTheEndIsRemindedOnceByAnUrgentPushThatOpensTheirNight(): void
    {
        $this->clockedIn($this->ada, $this->evening);
        $this->at('2027-03-06T22:14:00Z');
        self::assertSame([], $this->reminded());

        $this->at('2027-03-06T22:15:00Z');
        $this->at('2027-03-06T23:00:00Z');

        $sent = Vec\filter(self::service(RecordingPushSender::class)->sent, static fn (array $one): bool => Str\starts_with($one['notification']->subject, 'You are still clocked in'));
        self::assertCount(1, $sent);
        $push = $sent[0]['notification'];
        self::assertSame(['You are still clocked in · Owambe', ['Clock out when you leave.'], '/app/events/' . $this->eventId . '/my-night'], [$push->subject, $push->lines, $push->place]);
        self::assertFalse($push->notYetUrgent, 'time-sensitive, on the high-importance Event day channel');
        self::assertNull($push->actions, 'no Clock out button');
        self::assertSame(NotificationCategory::EventDay, $sent[0]['category']);
        self::assertSame([], $this->texts(), 'never both');
    }

    #[Test]
    public function twoPeopleStillClockedInOnOneShiftAreRemindedOnceEach(): void
    {
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->assign($this->evening, $bisi);
        $this->signedIn($bisi, 'bisi@example.com', withPush: true);
        $this->clockedIn($this->ada, $this->evening);
        $this->clockedIn($bisi, $this->evening);
        $this->at('2027-03-06T22:15:00Z');

        self::assertSame(['Ada Obi', 'Bisi Ola'], Vec\sort($this->reminded()));
    }

    #[Test]
    public function nobodyClockedOutNeverClockedInOrClockedOutByTheOrganiserIsReminded(): void
    {
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $chidi = $this->person('Chidi Eze', '0803 111 0011');

        foreach ([$bisi, $chidi] as $one) {
            $this->assign($this->evening, $one);
        }

        $this->signedIn($bisi, 'bisi@example.com', withPush: true);
        $this->signedIn($chidi, 'chidi@example.com', withPush: true);
        $this->clockedIn($this->ada, $this->evening);
        $this->clockedOut($this->ada, $this->evening, '2027-03-06T22:14:00Z');
        $this->clockedIn($bisi, $this->evening);
        $this->correctedOut($bisi, $this->evening, '2027-03-06T22:00:00Z');
        $this->at('2027-03-06T22:15:00Z');

        self::assertSame([], $this->reminded());
    }

    #[Test]
    public function anEndMovedLaterMovesTheReminder(): void
    {
        $this->clockedIn($this->ada, $this->evening);
        $this->editTimes($this->evening, '2027-03-06T18:00', '2027-03-06T23:30');
        $this->at('2027-03-06T22:15:00Z');
        self::assertSame([], $this->reminded());

        $this->at('2027-03-06T22:45:00Z');

        self::assertSame(['Ada Obi'], $this->reminded());
    }

    #[Test]
    public function aNewEndWhoseReminderTimeHasPassedSendsItAtOnce(): void
    {
        $this->clockedIn($this->ada, $this->evening);
        self::mockTime(new DateTimeImmutable('2027-03-06T21:00:00Z'));
        $this->editTimes($this->evening, '2027-03-06T18:00', '2027-03-06T21:30');
        $this->at('2027-03-06T21:00:00Z');

        self::assertSame(['Ada Obi'], $this->reminded());
    }

    #[Test]
    public function noneGoesOnceTheClockCardIsGone(): void
    {
        $this->clockedIn($this->ada, $this->evening);
        $this->at('2027-03-07T04:00:00Z');

        self::assertSame([], $this->reminded());
    }

    #[Test]
    public function oneTakenOffTheShiftHasNoReminderWaiting(): void
    {
        self::assertSame(1, $this->waiting());

        $this->as($this->owner, 'DELETE', $this->path('shifts/' . $this->evening . '/people/' . $this->ada));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));

        self::assertSame(0, $this->waiting(), 'one who clocked in stays on the shift (sc-234)');
    }

    #[Test]
    public function oneStillClockedInIsRemindedWhenTheEventFinishedAtTheirShiftsEnd(): void
    {
        $late = $this->newShift('2027-03-06T22:00', '2027-03-07T02:00');
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $this->assign($late, $bisi);
        $this->signedIn($bisi, 'bisi@example.com', withPush: true);
        $this->live();
        $this->clockedIn($bisi, $late, '2027-03-06T21:00:00Z');
        $this->at('2027-03-07T01:15:00Z');

        self::assertSame(['Bisi Ola'], $this->reminded());
    }

    #[Test]
    public function oneStillClockedInIsRemindedAfterEndNow(): void
    {
        $this->live();
        $this->clockedIn($this->ada, $this->evening);
        self::mockTime(new DateTimeImmutable('2027-03-06T21:00:00Z'));
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-06T22:15:00Z');

        self::assertSame(['Ada Obi'], $this->reminded());
    }

    #[Test]
    public function oneStillClockedInIsRemindedWhileTheEventIsPaused(): void
    {
        $this->live();
        $this->clockedIn($this->ada, $this->evening);
        self::mockTime(new DateTimeImmutable('2027-03-06T21:00:00Z'));
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->at('2027-03-06T22:15:00Z');

        self::assertSame(['Ada Obi'], $this->reminded());
    }

    #[Test]
    public function withTheSwitchOffNoneGoesByPushOrText(): void
    {
        $this->setCredits(100000);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->as($this->owner, 'PUT', $this->path('reminder'), ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->clockedIn($this->ada, $this->evening);
        $this->clockedIn($bisi, $this->evening);
        $this->at('2027-03-06T22:15:00Z');

        self::assertSame([], $this->reminded());
        self::assertSame([], $this->texts());
    }

    #[Test]
    public function oneWithoutPushIsTextedTheirOwnLinkAtAnyHourAndItIsMeteredAsAText(): void
    {
        $this->setCredits(100000);
        $night = $this->newShift('2027-03-06T20:00', '2027-03-07T01:00');
        $bisi = $this->texted('Bisi Ola', '0803 111 0010', $night);
        $this->clockedIn($bisi, $night);
        $this->at('2027-03-07T00:14:00Z');
        self::assertSame([], $this->texts());

        $this->at('2027-03-07T00:15:00Z');
        $this->at('2027-03-07T00:15:00Z');

        $texts = $this->texts();
        self::assertSame(['+2348031110010'], Vec\map($texts, static fn (array $one): string => $one['to']), 'at 01:15 their time, not held to 09:00, and once');
        self::assertStringStartsWith('Ìrè Events: you are still clocked in at Owambe. Clock out when you leave: http', $texts[0]['body']);
        self::assertStringContainsString('/w/', $texts[0]['body']);
        self::assertSame([], $this->reminded(), 'never both');
        self::assertSame(['sms'], $this->metered());
    }

    #[Test]
    public function oneWhoseEventDayPushIsOffIsTexted(): void
    {
        $this->setCredits(100000);
        $account = self::em()->find(StaffMember::class, $this->ada)?->getAccount() ?? self::fail('no account');
        self::em()->persist(new NotificationPreference($account, NotificationCategory::EventDay, NotificationChannel::Push, false));
        self::em()->flush();
        $this->clockedIn($this->ada, $this->evening);
        $this->at('2027-03-06T22:15:00Z');

        self::assertSame([], $this->reminded());
        self::assertSame(['+2348031110009'], Vec\map($this->texts(), static fn (array $one): string => $one['to']));
    }

    #[Test]
    public function aPushRefusedAsUnregisteredGoesByText(): void
    {
        $this->setCredits(100000);
        self::service(RecordingPushSender::class)->refusing = static function (): Throwable {
            self::em()->getConnection()->executeStatement('DELETE FROM push_targets');

            return new Unreachable('Every device it was registered on has gone.');
        };
        $this->clockedIn($this->ada, $this->evening);
        $this->at('2027-03-06T22:15:00Z');

        self::assertSame(['+2348031110009'], Vec\map($this->texts(), static fn (array $one): string => $one['to']));
    }

    #[Test]
    public function aPushRefusedForAnotherReasonSendsNoText(): void
    {
        $this->setCredits(100000);
        self::service(RecordingPushSender::class)->refusing = static fn (): Throwable => new RuntimeException('The push service is down.');
        $this->clockedIn($this->ada, $this->evening);
        $this->at('2027-03-06T22:15:00Z');
        $this->at('2027-03-06T23:15:00Z');

        self::assertSame([], $this->texts());
    }

    #[Test]
    public function aNumberThatStoppedTextsIsSentNothing(): void
    {
        $this->setCredits(100000);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        self::service(SmsKeywordAnswerer::class)->answer('+2348031110010', 'STOP');
        $this->clockedIn($bisi, $this->evening);
        $this->at('2027-03-06T22:15:00Z');

        self::assertSame([], $this->texts());
        self::assertSame([], $this->metered());
    }

    #[Test]
    public function oneWhoAgreedToWhatsAppAsAGuestIsTextedAndNothingGoesByWhatsApp(): void
    {
        $this->setCredits(100000);
        $this->guestAgreedToWhatsApp('Bisi Ola', '+2348031110010');
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->clockedIn($bisi, $this->evening);
        $this->at('2027-03-06T22:15:00Z');

        self::assertSame([NotificationChannel::Sms->value], self::em()->getConnection()->fetchFirstColumn(
            'SELECT channel FROM notification_deliveries WHERE type = :type AND recipient_id = :entry',
            ['type' => ClockOutReminderNotice::NAME, 'entry' => $bisi],
        ));
    }

    #[Test]
    public function withNoCreditsLeftTheTextIsNotSentNotChargedAndNeverSentLater(): void
    {
        $this->setCredits(0);
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->clockedIn($bisi, $this->evening);
        $this->at('2027-03-06T22:15:00Z');
        self::assertSame([], $this->texts());

        $this->setCredits(100000);
        $this->at('2027-03-06T23:30:00Z');

        self::assertSame([], $this->texts());
        self::assertSame([], $this->metered());
    }

    #[Test]
    public function aTextWhoseCreditsARefundTakesBeforeItsHandOffIsNotSentAndNeverSentLater(): void
    {
        $this->setCredits(0);
        $this->pack('txn_1');
        $bisi = $this->texted('Bisi Ola', '0803 111 0010');
        $this->clockedIn($bisi, $this->evening);
        $this->takeBackPackBeforeTheNextHandOff('txn_1');
        $this->at('2027-03-06T22:15:00Z');

        self::assertSame([], $this->texts());
        self::assertSame(['failed', 'no_credits'], self::em()->getConnection()->fetchNumeric(
            'SELECT status, not_sent_reason FROM notification_deliveries WHERE type = ? AND recipient_id = ?',
            [ClockOutReminderNotice::NAME, $bisi],
        ));

        $this->setCredits(100000);
        $this->at('2027-03-06T22:16:00Z');
        self::assertSame([], $this->texts());
    }

    #[Test]
    public function aChangeAfterItWentSendsNoSecond(): void
    {
        $this->clockedIn($this->ada, $this->evening);
        $this->at('2027-03-06T22:15:00Z');
        $this->editTimes($this->evening, '2027-03-06T18:00', '2027-03-06T23:45');
        $this->at('2027-03-06T23:00:00Z');

        self::assertSame(['Ada Obi'], $this->reminded());
    }

    #[Test]
    public function theCardCountsEachTextStillToComeForEachPersonOnEachShift(): void
    {
        $this->setCredits(100000);
        $night = $this->newShift('2027-03-07T00:00', '2027-03-07T02:00');
        $bisi = $this->person('Bisi Ola', '0803 111 0010');
        $chidi = $this->person('Chidi Eze', '0803 111 0011');
        $dayo = $this->person('Dayo Ade', null);
        $this->assign($this->evening, $bisi);
        $this->assign($night, $bisi);
        $this->assign($this->evening, $chidi);
        $this->assign($this->evening, $dayo);
        $emeka = $this->person('Emeka Udo', '0803 111 0013');
        $this->assign($this->evening, $emeka);
        self::service(SmsKeywordAnswerer::class)->answer('+2348031110013', 'STOP');

        self::assertSame(3, $this->card()['clockOutTexts'], 'two shifts of one person and two people on one shift; push, no number and stopped left out, briefed or not');

        $this->at('2027-03-06T22:15:00Z');
        self::assertSame(1, $this->card()['clockOutTexts'], 'a shift whose reminder time has passed drops out');

        $this->as($this->owner, 'PUT', $this->path('reminder'), ['on' => false]);
        self::assertSame(0, $this->card()['clockOutTexts']);
    }

    /** @return list<string> who each end-of-shift push went to */
    private function reminded(): array
    {
        return Vec\map(
            Vec\filter(self::service(RecordingPushSender::class)->sent, static fn (array $sent): bool => Str\starts_with($sent['notification']->subject, 'You are still clocked in')),
            static fn (array $sent): string => $sent['recipient']->name,
        );
    }

    private function waiting(): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne(
            "SELECT COUNT(*) FROM scheduled_notifications WHERE type = :type AND status = 'pending'",
            ['type' => ClockOutReminderNotice::NAME],
        ));
    }

    /** @return array<string, mixed> */
    private function card(): array
    {
        return $this->as($this->owner, 'GET', $this->path('reminder'));
    }

    private function clockedIn(string $staffId, string $shiftId, string $at = '2027-03-06T16:55:00Z'): void
    {
        self::em()->clear();
        $shift = self::em()->find(StaffShift::class, $shiftId) ?? self::fail('no shift ' . $shiftId);
        $entry = self::em()->find(StaffMember::class, $staffId) ?? self::fail('nobody ' . $staffId);
        $attendance = new ShiftAttendance($shift, $entry);
        $attendance->clockIn(new DateTimeImmutable($at));
        self::em()->persist($attendance);
        self::em()->flush();
    }

    private function clockedOut(string $staffId, string $shiftId, string $at): void
    {
        $this->attendance($staffId, $shiftId)->clockOut(new DateTimeImmutable($at));
        self::em()->flush();
    }

    private function correctedOut(string $staffId, string $shiftId, string $at): void
    {
        $this->attendance($staffId, $shiftId)->correctOut(new DateTimeImmutable($at), 'Ifeoma Nduka', new DateTimeImmutable($at));
        self::em()->flush();
    }

    private function attendance(string $staffId, string $shiftId): ShiftAttendance
    {
        self::em()->clear();
        $shift = self::em()->find(StaffShift::class, $shiftId) ?? self::fail('no shift ' . $shiftId);
        $entry = self::em()->find(StaffMember::class, $staffId) ?? self::fail('nobody ' . $staffId);

        return self::service(ShiftAttendanceRepository::class)->findOneOn($shift, $entry) ?? self::fail('not clocked in');
    }

    private function live(): void
    {
        $this->editEvent(['hosts' => ['Ada and Tunde']]);
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/make-live');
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
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $shiftId), ['startsAt' => $from, 'endsAt' => $to, 'needed' => 6]);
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

    /** The worker runs every step due by now. */
    private function at(string $instant): void
    {
        self::mockTime(new DateTimeImmutable($instant));

        do {
            $stepped = self::service(NotificationWorker::class)->step();
        } while ($stepped);
    }

    /** @return list<array{to: string, body: string}> */
    private function texts(): array
    {
        return Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): array => ['to' => $one['to'], 'body' => $one['body']]);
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

    /** A person not signed in to the app, with a number. */
    private function texted(string $name, string $mobile, ?string $shiftId = null): string
    {
        $one = $this->person($name, $mobile);
        $this->assign($shiftId ?? $this->evening, $one);

        return $one;
    }

    private function assign(string $shiftId, string $staffId): void
    {
        $this->as($this->owner, 'PUT', $this->path('shifts/' . $shiftId . '/people/' . $staffId));
        self::assertLessThan(300, $this->statusCode(), Json\encode($this->last()));
    }

    private function person(string $name, ?string $mobile): string
    {
        $this->as($this->owner, 'POST', $this->path(''), ['fullName' => $name, 'job' => $this->jobId, ...(null === $mobile ? [] : ['mobile' => ['countryCode' => 'NG', 'number' => $mobile]])]);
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
        $this->as($this->owner, 'POST', $this->path('shifts'), ['job' => $this->jobId, 'startsAt' => $from, 'endsAt' => $to, 'needed' => 6]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $shifts = Type\vec(Type\shape(['id' => Type\string(), 'startsAt' => Type\string()], true))->coerce($this->last()['shifts'] ?? null);

        return (Iter\search($shifts, static fn (array $shift): bool => Str\starts_with($shift['startsAt'], $from) && !Iter\contains($known, $shift['id'])) ?? self::fail('no shift at ' . $from))['id'];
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
