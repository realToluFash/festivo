<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Guest\Reminder\AnswerReminder;
use App\Domain\Messaging\Channel\EmailSender;
use App\Domain\Messaging\EmailSuppressions;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\Mail\MemberEmailHtml;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\GuestChannel;
use App\Enum\GuestSuppressionReason;
use App\Enum\MailProviderReport;
use App\Enum\MembershipStatus;
use App\Enum\NotificationAudienceKind;
use App\Enum\SeededRole;
use App\Enum\WhatsAppConsentHow;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Mailer\Envelope;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\RawMessage;

final class AnswerRemindersTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string EVENT = "Amara & Tobi's wedding";

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2030-10-01T08:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->draft('Africa/Lagos');
    }

    #[Test]
    public function publishingPlansADayAt10ForEachReminderTheReplyByDateGives(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();

        self::assertSame([
            '2030-10-25 09:00:00' => ['reply', 'names'],
            '2030-10-29 09:00:00' => ['notSure'],
            '2030-10-31 09:00:00' => ['reply', 'names'],
        ], $this->pending());
    }

    #[Test]
    public function aDraftPlansNothingAndItsSwitchCannotBePressed(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);

        self::assertSame([], $this->pending());
        $card = $this->card();
        self::assertFalse($card['published']);
        self::assertFalse($this->row($card)['on']);
        self::assertFalse($this->row($card)['available']);

        $this->as('PUT', $this->switchPath(), ['on' => false]);
        self::assertSame([409, ErrorCode::EventStateInvalid->type(), 'These are off while the event is a draft, and turn on when you publish it.'], [$this->statusCode(), $this->last()['type'] ?? null, $this->last()['detail'] ?? null]);
    }

    #[Test]
    public function aDayAlreadyPassedWhenItIsPlannedIsSkippedNotSentLate(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        self::mockTime(new DateTimeImmutable('2030-10-29T12:00:00Z'));
        $this->publish();

        self::assertSame(['2030-10-31 09:00:00' => ['reply', 'names']], $this->pending());
    }

    #[Test]
    public function movingTheReplyByDateMovesTheSendsStillToGo(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->patch(['replyBy' => '2030-11-05']);

        self::assertSame([
            '2030-10-29 09:00:00' => ['reply', 'names'],
            '2030-11-02 09:00:00' => ['notSure'],
            '2030-11-04 09:00:00' => ['reply', 'names'],
        ], $this->pending());
    }

    #[Test]
    public function movingTheEventMovesTheNotSureAskWithoutAReplyByDate(): void
    {
        $this->publish();
        self::assertSame(['2030-10-31 09:00:00' => ['notSure']], $this->pending());

        $this->patch(['startsAt' => '2030-11-21T16:00', 'endsAt' => '2030-11-22T02:00']);
        self::assertSame(['2030-11-07 09:00:00' => ['notSure']], $this->pending());
    }

    #[Test]
    public function withoutAReplyByDateTheNotSureAskIs14DaysBeforeTheEvent(): void
    {
        $this->publish();
        $this->guest('Tolu Bello', 'tolu@example.test', 'maybe');

        self::assertSame(['2030-10-31 09:00:00' => ['notSure']], $this->pending());
        $row = $this->row($this->card());
        self::assertTrue($row['noReplyBy']);
        self::assertTrue($row['available']);
        self::assertSame(['date' => '2030-10-31', 'count' => 1], $row['next']);
    }

    #[Test]
    public function withNoReplyByNoPicksCloseAndTheAskPassedItIsUnavailable(): void
    {
        $this->publish();
        self::mockTime(new DateTimeImmutable('2030-11-01T08:00:00Z'));

        $row = $this->row($this->card());
        self::assertTrue($row['unavailable']);
        self::assertFalse($row['available']);
        self::assertFalse($row['on']);
        self::assertNull($row['next']);

        $this->as('PUT', $this->switchPath(), ['on' => false]);
        self::assertSame([409, ErrorCode::EventStateInvalid->type(), 'Set a reply-by date to use this.'], [$this->statusCode(), $this->last()['type'] ?? null, $this->last()['detail'] ?? null]);
    }

    #[Test]
    public function eachGoesAt10ToThoseWhoStillOweAndAGuestWhoRepliedSinceGetsNothing(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $emeka = $this->guest('Emeka Nwosu', 'emeka@example.test');
        $this->guest('Kemi Bello', 'kemi@example.test', 'coming');
        $this->guest('Tolu Bello', 'tolu@example.test', 'maybe');

        self::mockTime(new DateTimeImmutable('2030-10-25T08:59:00Z'));
        $this->work();
        self::assertSame([], $this->toGuests());

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();
        $sent = $this->toGuests();
        self::assertSame(['emeka@example.test'], Vec\map($sent, static fn (array $one): ?string => $one['recipient']->emailAddress));
        self::assertStringStartsWith(self::EVENT . ': please reply by ', $sent[0]['notification']->subject);
        self::assertStringContainsString('Dear Emeka Nwosu,', $sent[0]['notification']->body);
        self::assertStringContainsString('There is still time to reply to your invitation to ' . self::EVENT, $sent[0]['notification']->body);
        self::assertMatchesRegularExpression("~Yes, I'll be there: \\S+\\?answer=coming\nSorry, I can't: \\S+\\?answer=notComing\nI'm not sure yet: \\S+\\?answer=maybe\n~", $sent[0]['notification']->body);
        self::assertStringNotContainsString('Open your invitation', $sent[0]['notification']->body);
        self::assertSame('Ìrè Events via Soirely', $sent[0]['notification']->senderName);

        self::mockTime(new DateTimeImmutable('2030-10-29T09:00:00Z'));
        $this->work();
        self::assertSame('tolu@example.test', $this->toGuests()[1]['recipient']->emailAddress ?? null);
        self::assertSame('Still not sure about ' . self::EVENT . '?', $this->toGuests()[1]['notification']->subject);
        self::assertMatchesRegularExpression("~Yes, I'll be there: \\S+\\?answer=coming\nSorry, I can't: \\S+\\?answer=notComing\n\n~", $this->toGuests()[1]['notification']->body);
        self::assertStringNotContainsString("I'm not sure yet", $this->toGuests()[1]['notification']->body);

        $this->reply($emeka, 'coming');
        self::mockTime(new DateTimeImmutable('2030-10-31T09:00:00Z'));
        $this->work();
        self::assertCount(2, $this->toGuests());
    }

    #[Test]
    public function aGuestOwingSeveralThingsTheSameDayGetsOneMessageListingThemInOrder(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $course = $this->as('POST', '/api/events/' . $this->eventId . '/menu/courses', ['name' => 'Main', 'servedAt' => null]);
        self::assertSame(201, $this->statusCode(), Json\encode($course));
        $this->as('POST', '/api/events/' . $this->eventId . '/menu/courses/' . Type\string()->coerce($course['courseId'] ?? null) . '/dishes', ['name' => 'Jollof rice', 'containsNone' => true, 'onlyForEvent' => true]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->publish();
        $this->guest('Kemi Bello', 'kemi@example.test', 'coming', unnamed: 1);

        self::assertSame(['reply', 'names', 'meals'], $this->pending()['2030-10-25 09:00:00'] ?? null);

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();

        $sent = $this->toGuests();
        self::assertCount(1, $sent);
        self::assertSame(self::EVENT . ': we still need your answer', $sent[0]['notification']->subject);
        $body = $sent[0]['notification']->body;
        self::assertStringContainsString('Your hosts still need:', $body);
        $names = Str\search($body, '- The names of the people coming with you') ?? 0;
        $meals = Str\search($body, '- Your meal choices, by ') ?? 0;
        self::assertGreaterThan(0, $names);
        self::assertGreaterThan($names, $meals);
        self::assertStringContainsString('Open your invitation: ', $body);
        self::assertStringNotContainsString('?answer=', $body);
    }

    #[Test]
    public function aGuestOwingOnlyNamesIsAskedToAddThem(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Kemi Bello', 'kemi@example.test', 'coming', unnamed: 1);

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();

        $sent = $this->toGuests();
        self::assertCount(1, $sent);
        self::assertStringContainsString('Add their names: ', $sent[0]['notification']->body);
        self::assertStringNotContainsString('Open your invitation', $sent[0]['notification']->body);
    }

    #[Test]
    public function aChooseByDateMovedByTheStartPlansItsMealsRemindersFromTheNewDate(): void
    {
        $starter = $this->course('Starter');
        $pepperSoup = $this->dish($starter, 'Pepper soup');
        $this->as('PUT', '/api/events/' . $this->eventId . '/menu/courses/' . $starter, ['name' => 'Starter', 'answer' => 'choose', 'skippable' => false, 'default' => ['dish' => $pepperSoup, 'chooseBy' => '2030-11-10']]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->dish($starter, 'Asun');
        $this->publish();
        $this->guest('Kemi Bello', 'kemi@example.test', 'coming');

        $meals = fn (): array => Dict\filter($this->pending(), static fn (array $dues): bool => Iter\contains($dues, 'meals'));
        self::assertSame(['2030-11-03 09:00:00' => ['meals'], '2030-11-09 09:00:00' => ['meals']], $meals());

        $this->patch(['startsAt' => '2030-11-06T16:00', 'endsAt' => '2030-11-07T02:00']);

        self::assertSame(['2030-10-29 09:00:00' => ['meals'], '2030-11-04 09:00:00' => ['meals']], $meals());
    }

    #[Test]
    public function aCourseWhosePicksHaveClosedIsNoLongerOwedAndTheDateIsTheSoonestStillOpen(): void
    {
        $this->patch(['replyBy' => '2030-11-10']);
        $starter = $this->course('Starter');
        $pepperSoup = $this->dish($starter, 'Pepper soup');
        $this->as('PUT', '/api/events/' . $this->eventId . '/menu/courses/' . $starter, ['name' => 'Starter', 'answer' => 'choose', 'skippable' => false, 'default' => ['dish' => $pepperSoup, 'chooseBy' => '2030-11-01']]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $main = $this->course('Main');
        $this->dish($main, 'Jollof rice');
        $this->publish();
        $this->guest('Kemi Bello', 'kemi@example.test', 'coming');
        $ada = $this->guest('Ada Obi', 'ada@example.test', 'coming');
        self::connection()->executeStatement(
            <<<'SQL'
                INSERT INTO meal_answers (id, guest_id, course_id, kind, options, allergens_at_pick, overridden, changed_allergens, created_at, updated_at)
                VALUES (gen_random_uuid(), :guest, :course, 'skipped', '[]', '[]', '[]', '[]', NOW(), NOW())
                SQL,
            ['guest' => $ada, 'course' => $main],
        );

        self::assertSame(['meals'], $this->pending()['2030-10-25 09:00:00'] ?? null);
        self::assertSame(['reply', 'names', 'meals'], $this->pending()['2030-11-03 09:00:00'] ?? null);

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();
        self::assertSame(['ada@example.test', 'kemi@example.test'], Vec\sort(Vec\map($this->toGuests(), static fn (array $one): ?string => $one['recipient']->emailAddress)));
        $kemi = Vec\filter($this->toGuests(), static fn (array $one): bool => 'kemi@example.test' === $one['recipient']->emailAddress)[0] ?? self::fail('Kemi was sent nothing');
        self::assertStringContainsString('November 1,', $kemi['notification']->subject);
        self::assertStringContainsString('Choose your meals: ', $kemi['notification']->body);
        self::assertStringNotContainsString('Open your invitation', $kemi['notification']->body);

        self::mockTime(new DateTimeImmutable('2030-11-03T09:00:00Z'));
        $this->work();

        $sent = Vec\slice($this->toGuests(), 2);
        self::assertSame(['kemi@example.test'], Vec\map($sent, static fn (array $one): ?string => $one['recipient']->emailAddress));
        self::assertStringContainsString('November 10,', $sent[0]['notification']->subject);
    }

    #[Test]
    public function aDayFiredTwiceOrPlannedAgainSendsOnce(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Emeka Nwosu', 'emeka@example.test');
        $this->patch(['replyBy' => '2030-11-01']);
        $this->switchTo(false);
        $this->switchTo(true);

        self::assertCount(3, $this->pending());

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();
        self::connection()->executeStatement("UPDATE scheduled_notifications SET status = 'pending' WHERE type = :type AND status = 'fanned_out' AND payload->>'day' = '2030-10-25'", ['type' => AnswerReminder::NAME]);
        $this->work();

        self::assertCount(1, $this->toGuests());
    }

    #[Test]
    public function noGuestGetsMoreThanFourForAnEvent(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Emeka Nwosu', 'emeka@example.test');

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();
        self::assertCount(1, $this->toGuests());
        self::connection()->executeStatement(
            <<<'SQL'
                INSERT INTO notification_deliveries (id, scheduled_notification_id, event_id, type, source_id, recipient_kind, recipient_id, channel, priority, status, due_at, next_attempt_at, attempts, created_at, finished_at)
                SELECT gen_random_uuid(), scheduled_notification_id, event_id, type, source_id || ':earlier' || n, recipient_kind, recipient_id, channel, priority, status, due_at, next_attempt_at, attempts, created_at, finished_at
                FROM notification_deliveries, generate_series(1, 3) AS n
                WHERE type = :type
                SQL,
            ['type' => AnswerReminder::NAME],
        );

        self::assertSame(['date' => '2030-10-29', 'count' => 0], $this->row($this->card())['next']);
        self::assertSame(0, $this->row($this->card())['waiting']);
        self::mockTime(new DateTimeImmutable('2030-10-31T09:00:00Z'));
        $this->work();

        self::assertCount(1, $this->toGuests());
    }

    #[Test]
    public function aPausedEventsSendWaitsAndIsNotSentLateAfterItsDay(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Emeka Nwosu', 'emeka@example.test');
        $this->as('POST', '/api/events/' . $this->eventId . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();
        self::assertSame([], $this->toGuests());

        self::mockTime(new DateTimeImmutable('2030-10-26T09:00:00Z'));
        $this->as('POST', '/api/events/' . $this->eventId . '/resume');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->work();

        self::assertSame([], $this->toGuests());
        self::assertSame(['2030-10-29 09:00:00', '2030-10-31 09:00:00'], Vec\keys($this->pending()));
    }

    #[Test]
    public function aPauseLiftedLaterTheSameDayDoesNotSendTheDaysReminderLate(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Emeka Nwosu', 'emeka@example.test');
        self::mockTime(new DateTimeImmutable('2030-10-25T08:00:00Z'));
        $this->as('POST', '/api/events/' . $this->eventId . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();
        self::mockTime(new DateTimeImmutable('2030-10-25T16:00:00Z'));
        $this->as('POST', '/api/events/' . $this->eventId . '/resume');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->work();

        self::assertSame([], $this->toGuests());
    }

    #[Test]
    public function anEventCalledOffOrDeletedSendsNone(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Emeka Nwosu', 'emeka@example.test');
        $other = $this->draft('Africa/Lagos');
        $this->patch(['replyBy' => '2030-11-01'], $other);
        $this->publish($other);
        $this->guest('Kemi Bello', 'kemi@example.test', null, $other);

        $this->as('POST', '/api/events/' . $this->eventId . '/end');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([], $this->pending());

        self::connection()->executeStatement('UPDATE events SET deleted_at = NOW() WHERE id = :id', ['id' => $other]);
        self::em()->clear();
        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();

        self::assertSame([], $this->toGuests());
    }

    #[Test]
    public function acrossAChangeOfClocksEachStillGoesAt10OnTheEventsClock(): void
    {
        $this->eventId = $this->draft('Europe/London');
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();

        self::assertSame(['2030-10-25 09:00:00', '2030-10-29 10:00:00', '2030-10-31 10:00:00'], Vec\keys($this->pending()));
    }

    #[Test]
    public function switchingOffCancelsWhatIsWaitingAndOnPlansItAgainWithTheNextDateAndCount(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Emeka Nwosu', 'emeka@example.test');
        $this->guest('Ada Obi', 'ada@example.test');
        $this->guest('Tolu Bello', 'tolu@example.test', 'maybe');
        $this->guest('Kemi Bello', 'kemi@example.test', 'coming');

        $row = $this->row($this->card());
        self::assertTrue($row['on']);
        self::assertSame(['date' => '2030-10-25', 'count' => 2], $row['next']);
        self::assertSame(5, $row['waiting']);
        self::assertSame('10:00', $row['time']);

        $off = $this->switchTo(false);
        self::assertFalse($this->row($off)['on']);
        self::assertNull($this->row($off)['next']);
        self::assertSame([], $this->pending());

        $on = $this->switchTo(true);
        self::assertSame(['date' => '2030-10-25', 'count' => 2], $this->row($on)['next']);
        self::assertCount(3, $this->pending());
        self::assertSame(
            [['guests.answer_reminders_switched', '{"answerReminders":[true,false]}'], ['guests.answer_reminders_switched', '{"answerReminders":[false,true]}']],
            self::connection()->fetchAllNumeric("SELECT action, changes::text FROM audit_entries WHERE action = 'guests.answer_reminders_switched' ORDER BY occurred_at, id"),
        );
    }

    #[Test]
    public function withoutMessagesManageTheCardReadsButTheSwitchIsRefused403AndStaysOn(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Emeka Nwosu', 'emeka@example.test');
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);

        $card = $this->as('GET', '/api/events/' . $this->eventId . '/automatic-messages', user: $viewer);
        self::assertSame(200, $this->statusCode(), Json\encode($card));
        self::assertTrue($this->row($card)['on']);

        $this->as('PUT', $this->switchPath(), ['on' => false], user: $viewer);
        self::assertSame(403, $this->statusCode());
        self::assertTrue($this->row($this->card())['on']);
        self::assertCount(3, $this->pending());
        self::assertSame(0, self::connection()->fetchOne("SELECT COUNT(*) FROM audit_entries WHERE action = 'guests.answer_reminders_switched'"));
    }

    #[Test]
    public function aGuestWithNoEmailOneUnsubscribedAndOneBouncingAreEachSentNothingAndRecordedWithWhy(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Emeka Nwosu', 'emeka@example.test');
        $ada = $this->guest('Ada Obi', null);
        $tolu = $this->guest('Tolu Bello', 'tolu@example.test');
        $bouncing = $this->guest('Kemi Bello', 'kemi@example.test');
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Email, 'tolu@example.test', GuestSuppressionReason::Unsubscribed);
        self::connection()->executeStatement('UPDATE guests SET email_bouncing_at = NOW() WHERE id = :id', ['id' => $bouncing]);

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();

        self::assertSame(['emeka@example.test'], Vec\map($this->toGuests(), static fn (array $one): ?string => $one['recipient']->emailAddress));
        $notSent = Dict\from_entries(Vec\map(
            self::connection()->fetchAllAssociative("SELECT recipient_id, status, not_sent_reason FROM notification_deliveries WHERE type = :type AND status <> 'sent'", ['type' => AnswerReminder::NAME]),
            static fn (array $one): array => [Type\string()->coerce($one['recipient_id']), [$one['status'], $one['not_sent_reason']]],
        ));
        self::assertEquals([
            $ada => ['failed', 'no_address'],
            $tolu => ['failed', 'unsubscribed'],
            $bouncing => ['failed', 'bouncing'],
        ], $notSent);
    }

    #[Test]
    public function aStoppedAddressCountsAsAnAnswerReminderDeliveryRecordedAsBouncing(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Emeka Nwosu', 'emeka@example.test');
        $tomas = $this->guest('Tomás Ferreira', 'tomas@example.test');
        self::service(EmailSuppressions::class)->suppress('tomas@example.test', MailProviderReport::Bounced);

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();

        self::assertSame(
            [['status' => 'failed', 'not_sent_reason' => 'bouncing']],
            self::connection()->fetchAllAssociative(
                'SELECT status, not_sent_reason FROM notification_deliveries WHERE type = :type AND recipient_id = :recipient',
                ['type' => AnswerReminder::NAME, 'recipient' => $tomas],
            ),
        );
        $listed = $this->as('GET', $this->messagesPath());
        self::assertSame(2, Type\shape(['automatic' => Type\vec(Type\shape(['deliveries' => Type\int()], true))], true)->coerce($listed)['automatic'][0]['deliveries']);
    }

    #[Test]
    public function anAddressTheProviderRefusesIsNotSentAtOnceAsAManualSendRecordsIt(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $tomas = $this->guest('Tomás Ferreira', 'tomas@example.test');
        self::service(RecordingEmailSender::class)->through = new EmailSender(new class implements MailerInterface {
            public function send(RawMessage $message, ?Envelope $envelope = null): void
            {
                throw new TransportException('Expected response code "250" but got code "406", with message "406 You tried to send to a recipient that has been marked as inactive."', 406);
            }
        }, 'notices@soirely.test', self::service(MemberEmailHtml::class));

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();

        self::assertSame(
            [['recipient_id' => $tomas, 'status' => 'failed', 'not_sent_reason' => 'provider_blocked', 'attempts' => 1]],
            self::connection()->fetchAllAssociative('SELECT recipient_id, status, not_sent_reason, attempts FROM notification_deliveries WHERE type = :type', ['type' => AnswerReminder::NAME]),
        );
        self::assertNull(self::connection()->fetchOne('SELECT email_bouncing_at FROM guests WHERE id = :id', ['id' => $tomas]));
    }

    #[Test]
    public function aGuestHeldBackByTheCapIsNotCountedAmongThoseItCannotReach(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $emeka = $this->guest('Emeka Nwosu', 'emeka@example.test');

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();
        self::connection()->executeStatement(
            <<<'SQL'
                INSERT INTO notification_deliveries (id, scheduled_notification_id, event_id, type, source_id, recipient_kind, recipient_id, channel, priority, status, due_at, next_attempt_at, attempts, created_at, finished_at)
                SELECT gen_random_uuid(), scheduled_notification_id, event_id, type, source_id || ':earlier' || n, recipient_kind, recipient_id, channel, priority, status, due_at, next_attempt_at, attempts, created_at, finished_at
                FROM notification_deliveries, generate_series(1, 3) AS n
                WHERE type = :type
                SQL,
            ['type' => AnswerReminder::NAME],
        );
        self::connection()->executeStatement('UPDATE guests SET email_bouncing_at = NOW() WHERE id = :id', ['id' => $emeka]);

        self::mockTime(new DateTimeImmutable('2030-10-31T09:00:00Z'));
        $this->work();

        self::assertSame([['cancelled', null]], self::connection()->fetchAllNumeric("SELECT status, not_sent_reason FROM notification_deliveries WHERE type = :type AND status <> 'sent'", ['type' => AnswerReminder::NAME]));
    }

    #[Test]
    public function eachDaysSendIsListedInMessagesWithItsReachAndOpensToEveryGuestByName(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Emeka Nwosu', 'emeka@example.test');
        $this->guest('Ada Obi', null);
        $this->guest('Tolu Bello', 'tolu@example.test');
        $bouncing = $this->guest('Kemi Bello', 'kemi@example.test');
        $this->guest('Bayo Ade', 'bayo@example.test', 'coming');
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Email, 'tolu@example.test', GuestSuppressionReason::Unsubscribed);
        self::connection()->executeStatement('UPDATE guests SET email_bouncing_at = NOW() WHERE id = :id', ['id' => $bouncing]);

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();

        $listed = $this->as('GET', $this->messagesPath());
        self::assertSame(200, $this->statusCode(), Json\encode($listed));
        self::assertSame([], $listed['messages'] ?? null);
        self::assertSame([[
            'id' => '2030-10-25',
            'name' => 'reminders',
            'channels' => ['email'],
            'sentAt' => '2030-10-25T09:00:00+00:00',
            'reached' => 0,
            'deliveries' => 4,
            'sending' => false,
        ]], $listed['automatic'] ?? null);

        $opened = Type\shape(['send' => Type\shape(['reached' => Type\int(), 'deliveries' => Type\vec(Type\shape(['name' => Type\nullable(Type\string()), 'state' => Type\string(), 'reason' => Type\nullable(Type\string())], true))], true)])->coerce($this->as('GET', $this->messagesPath() . '/automatic/reminders/2030-10-25'));
        self::assertSame(0, $opened['send']['reached']);
        self::assertSame([
            ['Ada Obi', 'not_sent', 'no_address'],
            ['Emeka Nwosu', 'sent', null],
            ['Kemi Bello', 'not_sent', 'bouncing'],
            ['Tolu Bello', 'not_sent', 'unsubscribed'],
        ], Vec\map($opened['send']['deliveries'], static fn (array $one): array => [$one['name'], $one['state'], $one['reason']]));
    }

    #[Test]
    public function aDayWhoseAudienceAnsweredBeforeItWentAddsNoRow(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $emeka = $this->guest('Emeka Nwosu', 'emeka@example.test');
        $this->reply($emeka, 'coming');

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();

        self::assertSame([], $this->as('GET', $this->messagesPath())['automatic'] ?? null);
        $this->as('GET', $this->messagesPath() . '/automatic/reminders/2030-10-25');
        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function anOpenedSendListsEveryGuestOfA61GuestAudienceByName(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $names = Vec\map(Vec\range(1, 61), static fn (int $n): string => Str\format('Guest %02d', $n));

        foreach (Vec\reverse($names) as $name) {
            $this->guest($name, Str\lowercase(Str\replace($name, ' ', '')) . '@example.test');
        }

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();

        $opened = Type\shape(['send' => Type\shape(['deliveries' => Type\vec(Type\shape(['name' => Type\string()], true))], true)])->coerce($this->as('GET', $this->messagesPath() . '/automatic/reminders/2030-10-25'));
        self::assertSame($names, Vec\map($opened['send']['deliveries'], static fn (array $one): string => $one['name']));
    }

    #[Test]
    public function aManualSendStillGoesBesideThem(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $this->guest('Emeka Nwosu', 'emeka@example.test');

        $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['audience' => 'all', 'message' => 'Dinner starts at seven.']);
        self::assertSame(202, $this->statusCode(), Json\encode($this->last()));
        $this->work();

        self::assertCount(1, $this->toGuests());
        self::assertCount(3, $this->pending());
    }

    /** sc-3954: Soirely delivered them no invitation, so their reminder goes by email, whatever else they have. */
    #[Test]
    public function aGuestMarkedInvitedByHandIsRemindedByEmailEvenWithAMobileTheyAgreedToWhatsAppOn(): void
    {
        $this->patch(['replyBy' => '2030-11-01']);
        $this->publish();
        $emeka = $this->guest('Emeka Nwosu', 'emeka@example.test');
        self::connection()->executeStatement('UPDATE guests SET mobile = :mobile WHERE id = :id', ['mobile' => '+2348031234567', 'id' => $emeka]);
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(WhatsAppConsents::class)->byHost(self::em()->find(Guest::class, $emeka) ?? self::fail('no guest'), $owner, WhatsAppConsentHow::InPerson);
        self::em()->clear();

        self::mockTime(new DateTimeImmutable('2030-10-25T09:00:00Z'));
        $this->work();

        self::assertSame(['emeka@example.test'], Vec\map($this->toGuests(), static fn (array $one): ?string => $one['recipient']->emailAddress));
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
    }

    private function course(string $name): string
    {
        $answer = $this->as('POST', '/api/events/' . $this->eventId . '/menu/courses', ['name' => $name, 'servedAt' => null]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\string()->coerce($answer['courseId'] ?? null);
    }

    private function dish(string $courseId, string $name): string
    {
        $answer = $this->as('POST', '/api/events/' . $this->eventId . '/menu/courses/' . $courseId . '/dishes', ['name' => $name, 'containsNone' => true, 'onlyForEvent' => true]);
        self::assertSame(201, $this->statusCode(), Json\encode($answer));

        return Type\string()->coerce($answer['dishId'] ?? null);
    }

    private function messagesPath(): string
    {
        return '/api/events/' . $this->eventId . '/messages';
    }

    private function switchPath(): string
    {
        return '/api/events/' . $this->eventId . '/automatic-messages/reminders';
    }

    /** @return array<string, mixed> */
    private function switchTo(bool $on): array
    {
        $card = $this->as('PUT', $this->switchPath(), ['on' => $on]);
        self::assertSame(200, $this->statusCode(), Json\encode($card));

        return $card;
    }

    /** @return array<string, mixed> */
    private function card(): array
    {
        $card = $this->as('GET', '/api/events/' . $this->eventId . '/automatic-messages');
        self::assertSame(200, $this->statusCode(), Json\encode($card));

        return $card;
    }

    /**
     * @param array<string, mixed> $card
     *
     * @return array<string, mixed>
     */
    private function row(array $card): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($card['rows'] ?? [])[0] ?? self::fail('no row');
    }

    /** @return array<string, list<string>> each send still to go, by when it is due in UTC */
    private function pending(): array
    {
        $rows = self::connection()->fetchAllAssociative(
            "SELECT to_char(due_at, 'YYYY-MM-DD HH24:MI:SS') AS due, payload->'dues' AS dues FROM scheduled_notifications WHERE type = :type AND event_id = :event AND status = 'pending' ORDER BY due_at",
            ['type' => AnswerReminder::NAME, 'event' => $this->eventId],
        );

        return Dict\from_entries(Vec\map($rows, static fn (array $row): array => [
            Type\string()->coerce($row['due']),
            Json\typed(Type\string()->coerce($row['dues']), Type\vec(Type\string())),
        ]));
    }

    /** Invited, so a reply is owed until they give one. */
    private function guest(string $name, ?string $email, ?string $reply = null, ?string $eventId = null, int $unnamed = 0): string
    {
        $body = $this->as('POST', '/api/events/' . ($eventId ?? $this->eventId) . '/guests', [
            'fullName' => $name,
            'email' => $email,
            'companions' => Vec\fill(Type\uint()->coerce($unnamed), ['fullName' => null]),
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE guests SET invited_at = NOW() WHERE id = :id', ['id' => $id]);

        if (null !== $reply) {
            $this->reply($id, $reply);
        }

        self::em()->clear();

        return $id;
    }

    private function reply(string $guestId, string $reply): void
    {
        self::connection()->executeStatement('UPDATE guests SET reply = :reply WHERE id = :id OR host_id = :id', ['reply' => $reply, 'id' => $guestId]);
        self::em()->clear();
    }

    /** @return list<array{delivery: string, recipient: Recipient, notification: RenderedNotification}> */
    private function toGuests(): array
    {
        return Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => NotificationAudienceKind::Guest === $sent['recipient']->kind);
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }
    }

    private function member(string $address, EventRole $on): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $this->organisation, 'seededAs' => SeededRole::Member]);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        self::em()->persist(new Membership($organisation, $user, Type\instance_of(Role::class)->coerce($role), MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($user, $this->eventId, $on);

        return $user;
    }

    private static function connection(): Connection
    {
        return self::service(Connection::class);
    }

    private function draft(string $zone): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => self::EVENT, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => $zone, 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        self::em()->clear();

        return $id;
    }

    private function publish(?string $eventId = null): void
    {
        $this->as('POST', '/api/events/' . ($eventId ?? $this->eventId) . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::connection()->executeStatement('UPDATE events SET answer_reminder_texts = true WHERE id = :id', ['id' => ($eventId ?? $this->eventId)]);
    }

    /** @param array<string, mixed> $fields */
    private function patch(array $fields, ?string $eventId = null): void
    {
        $path = '/api/events/' . ($eventId ?? $this->eventId);
        $this->as('GET', $path);
        $tag = (string) $this->client->getResponse()->headers->get('ETag');
        $this->as('PATCH', $path, $fields, $tag);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null, ?string $ifMatch = null, ?User $user = null): array
    {
        $who = self::em()->find(User::class, ($user ?? $this->owner)->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ] + (null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch]), content: match ($body) {
            null => null,
            [] => '{}',
            default => Json\encode($body),
        });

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
