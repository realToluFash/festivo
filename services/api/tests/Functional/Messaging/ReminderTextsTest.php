<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Guest\Reminder\AnswerReminder;
use App\Domain\Guest\Reminder\AnswerReminderDates;
use App\Domain\Guest\Reminder\AutomaticCredits;
use App\Domain\Guest\Reminder\BeforeYouCome;
use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\AnswerDue;
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\WhatsAppConsentHow;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\ArrayParameterType;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\DependencyFactory;
use Doctrine\Migrations\Version\Version;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** Reminders to answer by SMS only once the host ticks it, in the invitation's check or on the row's second switch (sc-163997). */
final class ReminderTextsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array REPLY_DAYS = ['2026-12-05T10:00:00Z', '2026-12-11T10:00:00Z'];

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-11-20T15:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        self::connection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = 100000 WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        );
        $this->eventId = $this->live();
    }

    #[Test]
    public function aNewEventRemindsByEmailOnlyAndAGuestInvitedByTextWithNoEmailIsListedNoEmailAddress(): void
    {
        $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $bisi = $this->add('Bisi Bello', null, '+2348031234568');
        $this->invite(['email', 'sms']);
        $spent = $this->spent();

        $row = $this->row('reminders');
        self::assertFalse($row['texts']);
        self::assertSame(0, Iter\reduce(self::service(AutomaticCredits::class)->sends($this->event()), static fn (int $sum, array $send): int => $sum + $send['credits'], 0), 'nothing is set aside for the texts, and the 48-hour warning counts none');

        $this->sendAt(self::REPLY_DAYS[0]);

        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent, 'no reminder goes by text');
        self::assertSame($spent, $this->spent());
        self::assertSame(
            [['email', 'failed', 'no_address']],
            self::connection()->fetchAllNumeric('SELECT channel, status, not_sent_reason FROM notification_deliveries WHERE type = :type AND recipient_id = :bisi', ['type' => AnswerReminder::NAME, 'bisi' => $bisi]),
            'All messages lists her with No email address',
        );
    }

    #[Test]
    public function anEventPublishedBeforeTheMigrationKeepsItsTextsAndADraftStartsOff(): void
    {
        $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $this->invite(['email', 'sms']);
        $paused = $this->draft('Paused');
        self::connection()->executeStatement("UPDATE events SET status = 'paused' WHERE id = :id", ['id' => $paused]);
        $draft = $this->draft('Draft');

        self::connection()->executeStatement('ALTER TABLE guest_messages DROP reminders_by_sms');
        self::connection()->executeStatement('ALTER TABLE events DROP answer_reminder_texts');
        $factory = self::serviceById('doctrine.migrations.dependency_factory', DependencyFactory::class);
        $migration = $factory->getMigrationRepository()->getMigration(new Version('DoctrineMigrations\Version20261216120000'))->getMigration();
        $migration->up(new Schema());
        foreach ($migration->getSql() as $query) {
            self::connection()->executeStatement($query->getStatement());
        }
        self::em()->clear();

        self::assertSame(
            [true, true, false],
            Vec\map([$this->eventId, $paused, $draft], static fn (string $id): bool => Type\bool()->coerce(self::connection()->fetchOne('SELECT answer_reminder_texts FROM events WHERE id = :id', ['id' => $id]))),
            'live and paused events start on, a draft off',
        );

        $this->sendAt(self::REPLY_DAYS[0]);

        self::assertCount(1, self::service(RecordingTextMessageSender::class)->sent, 'its reminders still text');
    }

    #[Test]
    public function theRowsAlsoBySmsFigureIsWhatSwitchingItOnAddsAndThenWhatItSpends(): void
    {
        $this->add('Chidi Eze', 'chidi@example.test', '+447700900003');
        $this->invite(['email']);
        self::assertNull($this->row('reminders')['textsCredits'], 'a guest invited by email alone is never texted, so 0 shows nothing');

        $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $this->invite(['email', 'sms']);
        $off = Type\positive_int()->coerce($this->row('reminders')['textsCredits']);
        self::assertArrayNotHasKey('credits', $this->row('reminders'), 'the main switch has no figure');

        $this->switchTexts(true);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertTrue($this->row('reminders')['texts']);
        self::assertSame($off, $this->row('reminders')['textsCredits']);
        $spent = $this->spent();

        foreach (self::REPLY_DAYS as $day) {
            $this->sendAt($day);
        }

        self::assertSame($off, $this->spent() - $spent, 'what switching on added is what the texts were charged');
        self::assertSame(
            [['guests.answer_reminder_texts_switched', '{"answerReminderTexts":[false,true]}']],
            self::connection()->fetchAllNumeric("SELECT action, changes::text FROM audit_entries WHERE action = 'guests.answer_reminder_texts_switched'"),
        );
    }

    #[Test]
    public function theCheckOffersTheBoxForEverySmsGuestAndTheirNoEmailCountLeavingOutWhatsApp(): void
    {
        $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $this->invite(['email', 'sms']);
        $earlier = Type\positive_int()->coerce($this->row('reminders')['textsCredits']);

        $this->add('Bisi Bello', null, '+12025550123');
        $this->add('Chidi Eze', 'chidi@example.test');
        $dayo = $this->add('Dayo Ade', null, '+447700900004');
        self::service(WhatsAppConsents::class)->byHost(self::em()->find(Guest::class, $dayo) ?? self::fail('no guest'), self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), WhatsAppConsentHow::InPerson);
        self::em()->clear();

        $check = $this->check(['email', 'sms', 'whatsapp']);
        self::assertNull($check['reminders'], 'sc-5937\'s line never shows while it is off');
        $offer = Type\shape(['credits' => Type\positive_int(), 'noEmail' => Type\int()])->coerce($check['remindersTexts']);
        self::assertGreaterThan($earlier, $offer['credits'], 'Ada, invited by text in an earlier send, is counted with this send\'s Bisi');
        self::assertSame(1, $offer['noEmail'], 'Bisi; Dayo, invited by WhatsApp, is counted in neither');

        self::assertNull($this->check(['email'])['remindersTexts'], 'an email send texts nobody');
        self::assertNull($this->check(['email', 'whatsapp'])['remindersTexts'], 'nor does an email and WhatsApp send');

        $this->as('PUT', '/api/events/' . $this->eventId . '/automatic-messages/reminders', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($this->check(['email', 'sms'])['remindersTexts'], 'no box while Reminders to answer is off');
        $this->as('PUT', '/api/events/' . $this->eventId . '/automatic-messages/reminders', ['on' => true]);

        $this->invite(['email', 'sms', 'whatsapp']);
        self::assertSame($offer['credits'], $this->row('reminders')['textsCredits'], 'sent unticked, the setting stays off and the row offers what the box did');
        self::assertFalse($this->row('reminders')['texts']);
    }

    #[Test]
    public function sendingWithTheBoxTickedTurnsItOnAndTheLineShowsInItsPlace(): void
    {
        $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $offer = Type\shape(['credits' => Type\positive_int(), 'noEmail' => Type\int()])->coerce($this->check(['email', 'sms'])['remindersTexts']);

        $this->invite(['email', 'sms'], ['remindersBySms' => true]);

        self::assertTrue($this->row('reminders')['texts']);
        self::assertSame($offer['credits'], $this->row('reminders')['textsCredits']);
        $this->add('Bisi Bello', 'bisi@example.test', '+2348031234568');
        $check = $this->check(['email', 'sms']);
        self::assertNull($check['remindersTexts'], 'no checkbox once it is on');
        self::assertIsInt($check['reminders']);
        self::assertGreaterThan(0, $check['reminders'], 'sc-5937\'s line, unchanged');
    }

    #[Test]
    public function cancellingInTheTenSecondsCancelsTheSettingWithTheSendAndLettingItGoTurnsItOn(): void
    {
        $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $id = $this->countdown();
        $this->as('DELETE', '/api/events/' . $this->eventId . '/messages/' . $id . '/countdown');
        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));
        self::mockTime(new DateTimeImmutable('2026-11-20T15:01:00Z'));
        $this->work();
        self::assertFalse($this->row('reminders')['texts']);

        $this->countdown();
        self::assertFalse($this->row('reminders')['texts'], 'not before it goes');
        self::mockTime(new DateTimeImmutable('2026-11-20T15:02:00Z'));
        $this->work();
        self::assertTrue($this->row('reminders')['texts']);
    }

    #[Test]
    public function switchingOffWithATextWaitingFor09LeavesTheTextUnsentAndTheEmailSent(): void
    {
        $this->add('Bisi Bello', 'bisi@example.test', '+12025550123');
        $this->invite(['email', 'sms'], ['remindersBySms' => true]);
        self::service(RecordingEmailSender::class)->sent = [];
        self::mockTime(new DateTimeImmutable(self::REPLY_DAYS[0]));
        $this->work();
        self::assertCount(1, self::service(RecordingEmailSender::class)->sent);
        self::assertSame('pending', self::connection()->fetchOne("SELECT status FROM notification_deliveries WHERE type = :type AND channel = 'sms'", ['type' => AnswerReminder::NAME]), 'her text waits for 09:00 in Washington');

        $this->switchTexts(false);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::mockTime(new DateTimeImmutable('2026-12-05T15:00:00Z'));
        $this->work();

        self::assertSame('cancelled', self::connection()->fetchOne("SELECT status FROM notification_deliveries WHERE type = :type AND channel = 'sms'", ['type' => AnswerReminder::NAME]));
    }

    #[Test]
    public function theSwitchIsRefused403WithoutMessagesManageAnd409WhileADraft(): void
    {
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);
        $card = $this->as('GET', '/api/events/' . $this->eventId . '/automatic-messages', user: $viewer);
        self::assertSame(200, $this->statusCode(), Json\encode($card));
        $this->switchTexts(true, $viewer);
        self::assertSame(403, $this->statusCode());
        self::assertFalse($this->row('reminders')['texts']);

        $draft = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => 'Draft', 'type' => 'wedding', 'startsAt' => '2026-12-19T16:00', 'endsAt' => '2026-12-20T02:00', 'timeZone' => 'Europe/London', 'currency' => 'NGN']);
        $draftId = Type\shape(['id' => Type\string()], true)->coerce($draft['event'] ?? null)['id'];
        $this->as('PUT', '/api/events/' . $draftId . '/automatic-messages/reminders/texts', ['on' => true]);
        self::assertSame(409, $this->statusCode());
        self::assertFalse((self::em()->find(Event::class, $draftId) ?? self::fail('no draft'))->textsAnswerReminders(), 'a draft starts off');
    }

    /** @return iterable<string, array{bool, bool, ?string}> */
    public static function eveSettings(): iterable
    {
        yield 'both off' => [false, false, null];
        yield 'Before you come\'s texts alone' => [true, false, BeforeYouCome::NAME];
        yield 'the reminders\' texts alone' => [false, true, AnswerReminder::NAME];
        yield 'both on' => [true, true, BeforeYouCome::NAME];
    }

    /** A choose-by date can't be the event's day, so the eve's reminder is planned here as AnswerReminders plans one. */
    #[Test]
    #[DataProvider('eveSettings')]
    public function aGuestDueBothOnTheEveGetsOneTextWhoseSettingIsOn(bool $beforeYouComeTexts, bool $reminderTexts, ?string $textedAs): void
    {
        $course = $this->as('POST', '/api/events/' . $this->eventId . '/menu/courses', ['name' => 'Main', 'servedAt' => null]);
        $courseId = Type\string()->coerce($course['courseId'] ?? null);
        $this->as('POST', '/api/events/' . $this->eventId . '/menu/courses/' . $courseId . '/dishes', ['name' => 'Jollof rice', 'containsNone' => true, 'onlyForEvent' => true]);
        $this->as('PUT', '/api/events/' . $this->eventId . '/menu/courses/' . $courseId, ['name' => 'Main', 'answer' => 'choose', 'skippable' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::connection()->executeStatement('UPDATE menu_courses SET choose_by = :day WHERE id = :id', ['day' => '2026-12-19', 'id' => $courseId]);
        $funke = $this->add('Funke Ade', 'funke@example.test', '+2348031234568');
        $this->invite(['email', 'sms']);
        self::connection()->executeStatement("UPDATE guests SET reply = 'coming', replied_at = NOW() WHERE id = :id", ['id' => $funke]);
        self::em()->clear();
        $this->as('PUT', '/api/events/' . $this->eventId . '/automatic-messages/before-you-come/texts', ['on' => $beforeYouComeTexts]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->switchTexts($reminderTexts);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $event = $this->event();
        self::service(NotificationScheduler::class)->schedule(
            AnswerReminder::NAME,
            AnswerReminder::key($event, '2026-12-18'),
            $this->eventId . ':2026-12-18',
            AnswerReminderDates::trigger('2026-12-18'),
            GuestAudienceResolver::owing($event->getId(), [AnswerDue::Meals]),
            ['eventId' => $this->eventId, 'day' => '2026-12-18', 'dues' => [AnswerDue::Meals->value]],
            $event,
        );
        self::em()->clear();

        $this->sendAt('2026-12-18T10:00:00Z');

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertCount(1, self::service(RecordingEmailSender::class)->sent, 'one email: Before you come, with her meals in it');
        self::assertCount(null === $textedAs ? 0 : 1, self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame(
            null === $textedAs ? [] : [[$textedAs]],
            self::connection()->fetchAllNumeric("SELECT type FROM notification_deliveries WHERE recipient_id = :funke AND channel = 'sms' AND status = 'sent' AND collapsed_into IS NULL AND type IN (:types)", ['funke' => $funke, 'types' => [BeforeYouCome::NAME, AnswerReminder::NAME]], ['types' => ArrayParameterType::STRING]),
            'the one text is the one whose setting is on, Before you come\'s when both are',
        );
        self::assertSame(1, self::connection()->fetchOne("SELECT COUNT(*) FROM notification_deliveries WHERE recipient_id = :funke AND type = :type AND channel = 'email' AND collapsed_into IS NOT NULL", ['funke' => $funke, 'type' => AnswerReminder::NAME]), 'the reminder goes in Before you come\'s email');
    }

    private function draft(string $name): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2026-12-19T16:00', 'endsAt' => '2026-12-20T02:00', 'timeZone' => 'Europe/London', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function countdown(): string
    {
        $sent = $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => [['type' => 'notInvited']], 'channels' => ['email', 'sms'], 'goes' => 'countdown', 'remindersBySms' => true]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));

        return Type\string()->coerce($sent['id']);
    }

    private function switchTexts(bool $on, ?User $user = null): void
    {
        $this->as('PUT', '/api/events/' . $this->eventId . '/automatic-messages/reminders/texts', ['on' => $on], $user);
    }

    /** @param list<string> $channels
     * @return array<string, mixed> */
    private function check(array $channels): array
    {
        $check = $this->as('POST', '/api/events/' . $this->eventId . '/messages/check', ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => [['type' => 'notInvited']], 'channels' => $channels]);
        self::assertSame(200, $this->statusCode(), Json\encode($check));

        return $check;
    }

    /** @param list<string> $channels
     * @param array<string, mixed> $more */
    private function invite(array $channels, array $more = []): void
    {
        $sent = $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => [['type' => 'notInvited']], 'channels' => $channels, ...$more]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->work();
    }

    /** @return array<string, mixed> */
    private function row(string $key): array
    {
        $card = $this->as('GET', '/api/events/' . $this->eventId . '/automatic-messages');
        self::assertSame(200, $this->statusCode(), Json\encode($card));

        return Iter\first(Vec\filter(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($card['rows'] ?? []),
            static fn (array $row): bool => $key === $row['key'],
        )) ?? self::fail('no ' . $key . ' row');
    }

    private function event(): Event
    {
        return self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
    }

    private function spent(): int
    {
        return Type\int()->coerce(self::connection()->fetchOne('SELECT COALESCE(SUM(quantity * credits_per_unit), 0)::int FROM usage_records'));
    }

    /** Five hours on, a US number's text has waited for 09:00 its time and gone too. */
    private function sendAt(string $at): void
    {
        self::service(RecordingEmailSender::class)->sent = [];
        self::service(RecordingTextMessageSender::class)->sent = [];
        self::service(RecordingWhatsAppSender::class)->templates = [];
        $time = new DateTimeImmutable($at);
        self::mockTime($time);
        $this->work();
        self::mockTime($time->modify('+5 hours'));
        $this->work();
    }

    private function add(string $name, ?string $email, ?string $mobile = null): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE guests SET mobile = :mobile WHERE id = :id', ['mobile' => $mobile, 'id' => $id]);
        self::em()->clear();

        return $id;
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 100 && $worker->step()) {
            ++$steps;
        }

        self::em()->clear();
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

    private function live(): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => "Amara and Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2026-12-19T16:00', 'endsAt' => '2026-12-20T02:00', 'timeZone' => 'Europe/London', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE events SET hosts = :hosts, venue_name = :venue, reply_by = :replyBy WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'venue' => 'The Grand Ballroom', 'replyBy' => '2026-12-12', 'id' => $id]);
        self::em()->clear();
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private static function connection(): Connection
    {
        return self::service(Connection::class);
    }

    /** @param array<string, mixed>|null $body
     * @return array<string, mixed> */
    private function as(string $method, string $path, ?array $body = null, ?User $user = null): array
    {
        $who = self::em()->find(User::class, ($user ?? $this->owner)->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_IDEMPOTENCY_KEY' => SecureRandom\string(16),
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
