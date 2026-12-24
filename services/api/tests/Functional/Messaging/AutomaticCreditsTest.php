<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Billing\Meter\UnitPricer;
use App\Domain\Guest\Reminder\AnswerReminder;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\WhatsApp\WhatsAppMeteredUse;
use App\Domain\Messaging\WhatsApp\WhatsAppNoticeTemplate;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\AnswerDue;
use App\Enum\WhatsAppConsentHow;
use App\Locale\GuestLanguage;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

final class AutomaticCreditsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array REPLY_DAYS = ['2026-12-05T10:00:00Z', '2026-12-11T10:00:00Z'];

    private const string BEFORE_DAY = '2026-12-18T10:00:00Z';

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
        $this->setCredits(100000);
        $this->eventId = $this->live();
    }

    #[Test]
    public function theInvitationChecksRemindersLineIsWhatTheRemindersAreChargedIfNobodyAnswers(): void
    {
        $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $this->add('Bisi Bello', null, '+12025550123');
        $this->add('Chidi Eze', 'chidi@example.test');
        $dayo = $this->add('Dayo Ade', 'dayo@example.test', '+447700900004');
        self::service(WhatsAppConsents::class)->byHost(self::em()->find(Guest::class, $dayo) ?? self::fail('no guest'), self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), WhatsAppConsentHow::InPerson);
        self::em()->clear();

        self::assertSame(0, $this->check(['email'])['reminders'], 'email alone texts nobody');
        $reminders = Type\positive_int()->coerce($this->check(['email', 'sms'])['reminders']);

        $this->invite(['email', 'sms']);
        self::assertSame($reminders, $this->row('reminders')['textsCredits'], 'the check before the invitation is the row after it');
        $spent = $this->spent();

        foreach (self::REPLY_DAYS as $day) {
            $this->sendAt($day);
            self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates, 'no reminder goes by WhatsApp');
        }

        self::assertSame(['+12025550123', '+447700900004', '+2348031234567'], $this->texted(), 'a WhatsApp guest invited by text is reminded by text');
        self::assertSame($reminders, $this->spent() - $spent, 'the line is what the reminders were charged');
    }

    #[Test]
    public function theRemindersLineIsZeroWithRemindersToAnswerOffAndAbsentFromAnyOtherCheck(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $this->as('PUT', '/api/events/' . $this->eventId . '/automatic-messages/reminders', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertSame(0, $this->check(['email', 'sms'])['reminders']);

        $this->as('POST', '/api/events/' . $this->eventId . '/messages/check', ['kind' => 'message', 'audience' => 'chosen', 'guestIds' => [$ada], 'channels' => ['email', 'sms']]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($this->last()['reminders'] ?? null);
    }

    #[Test]
    public function theRemindersRowCountsEverySendStillToGoAsTheyAreCharged(): void
    {
        $this->add('Chidi Eze', 'chidi@example.test', '+447700900003');
        $this->invite(['email']);
        self::assertNull($this->row('reminders')['textsCredits'], 'a guest reminded by email alone takes nothing');

        $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $this->add('Bisi Bello', null, '+12025550123');
        $this->invite(['email', 'sms']);
        $credits = Type\positive_int()->coerce($this->row('reminders')['textsCredits']);
        $spent = $this->spent();

        $this->sendAt(self::REPLY_DAYS[0]);
        self::assertSame($credits, $this->spent() - $spent + Type\positive_int()->coerce($this->row('reminders')['textsCredits']), 'what went and what is left add up to the figure before');

        $this->sendAt(self::REPLY_DAYS[1]);
        self::assertSame($credits, $this->spent() - $spent);
        self::assertNull($this->row('reminders')['textsCredits'], 'nothing is left to send');
    }

    #[Test]
    public function aGuestWhoAnswersLeavesTheRemindersFigureAndComingAddsToBeforeYouComes(): void
    {
        $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $bisi = $this->add('Bisi Bello', null, '+12025550123');
        $this->invite(['email', 'sms']);
        $both = Type\positive_int()->coerce($this->row('reminders')['textsCredits']);
        self::assertNull($this->row('beforeYouCome')['textsCredits'], 'nobody is coming yet');

        $this->reply($bisi, 'coming');

        $adaAlone = Type\positive_int()->coerce($this->row('reminders')['textsCredits']);
        self::assertLessThan($both, $adaAlone);
        $before = Type\positive_int()->coerce($this->row('beforeYouCome')['textsCredits']);

        $this->as('PUT', $this->beforePath() . '/texts', ['on' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame($before, $this->row('beforeYouCome')['textsCredits'], 'on, its texts; off, what switching them on adds');
        self::assertSame($adaAlone, $this->row('reminders')['textsCredits'], 'no Before you come setting gates Reminders to answer');
    }

    #[Test]
    public function beforeYouComesFigureIsWhatItsTextsAreChargedWithAWhatsAppNumberCountedOnceOnWhatsApp(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $dayo = $this->add('Dayo Ade', 'dayo@example.test', '+447700900004');
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->reply($ada, 'coming');
        $this->reply($dayo, 'coming');
        self::service(WhatsAppConsents::class)->byHost(self::em()->find(Guest::class, $dayo) ?? self::fail('no guest'), self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), WhatsAppConsentHow::InPerson);
        self::em()->clear();

        $figure = Type\positive_int()->coerce($this->row('beforeYouCome')['textsCredits']);
        $this->as('PUT', $this->beforePath() . '/texts', ['on' => true]);
        self::assertSame($figure, $this->row('beforeYouCome')['textsCredits']);
        $spent = $this->spent();

        $this->sendAt(self::BEFORE_DAY);

        self::assertSame(['+2348031234567'], $this->texted());
        self::assertCount(1, self::service(RecordingWhatsAppSender::class)->templates);
        $whatsApp = WhatsAppMeteredUse::of('+447700900004', self::service(WhatsAppNoticeTemplate::class)->category) ?? self::fail('no WhatsApp price');
        self::assertSame($figure, $this->spent() - $spent + self::service(UnitPricer::class)->credits($whatsApp), 'the text as charged, and the WhatsApp message as its delivery will be');
        self::assertNull($this->row('beforeYouCome')['textsCredits'], 'after the day’s send, with its texts on, nothing is left');
    }

    #[Test]
    public function beforeYouComesFigureIsAbsentAtNoneAndAfterTheSendCountsOnlyGuestsWithNoEmailUntilTheStart(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test');
        $this->reply($ada, 'coming');
        $this->as('PUT', $this->beforePath() . '/texts', ['on' => true]);
        self::assertNull($this->row('beforeYouCome')['textsCredits'], 'on with nobody to text');
        $this->as('PUT', $this->beforePath() . '/texts', ['on' => false]);
        self::assertNull($this->row('beforeYouCome')['textsCredits'], 'off with nobody to text');

        $this->setMobile($ada, '+2348031234567');
        $this->reply($this->add('Funke Ade', null, '+2348031234568'), 'coming');
        $both = Type\positive_int()->coerce($this->row('beforeYouCome')['textsCredits']);

        $this->sendAt(self::BEFORE_DAY);

        $missed = Type\positive_int()->coerce($this->row('beforeYouCome')['textsCredits']);
        self::assertLessThan($both, $missed, 'only Funke, who has no email, is left to reach');

        self::mockTime(new DateTimeImmutable('2026-12-19T16:00:00Z'));
        self::assertNull($this->row('beforeYouCome')['textsCredits'], 'not once the event has started');
    }

    #[Test]
    public function theRemindersLineRendersEachGuestsTextInTheirOwnLanguage(): void
    {
        $english = $this->add('Ada Obi', null, '+2348031234567');
        $french = $this->add('Ade Obi', null, '+2348031234568');
        self::connection()->executeStatement('UPDATE guests SET language = :fr WHERE id = :id', ['fr' => 'fr', 'id' => $french]);
        $this->nameEventSoTheReminderIs(2, $english, 3, $french);

        $reminders = Type\positive_int()->coerce($this->check(['sms'])['reminders']);
        $this->invite(['sms']);
        $spent = $this->spent();

        foreach (self::REPLY_DAYS as $day) {
            $this->sendAt($day);
            self::assertSame([2, 3], Vec\sort(Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): int => SmsSegmentCounter::count($one['body'])->parts)));
        }

        self::assertSame($reminders, $this->spent() - $spent);
    }

    #[Test]
    public function sendAgainCountsOnlyWhatTheChosenGuestsStillOweAsTheRowDoes(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+2348031234567');
        $bisi = $this->add('Bisi Bello', null, '+12025550123');
        $chidi = $this->add('Chidi Eze', 'chidi@example.test', '+2348031234569');
        $this->invite(['email', 'sms']);
        $this->reply($ada, 'coming');
        $this->reply($chidi, 'maybe');

        self::assertSame(0, $this->again([$ada])['reminders'], 'a guest who has answered is reminded of nothing');
        self::assertSame($this->row('reminders')['textsCredits'], $this->again([$ada, $bisi, $chidi])['reminders'], 'Bisi on each reply day, Chidi on the Not sure yet day');

        $this->sendAt(self::REPLY_DAYS[0]);
        self::assertSame($this->row('reminders')['textsCredits'], $this->again([$bisi, $chidi])['reminders'], 'a guest already reminded has used one of their days');
    }

    #[Test]
    public function beforeYouComeLeavesOutAGuestWithNoEmailItsDaysSendAlreadyTexted(): void
    {
        $this->reply($this->add('Funke Ade', null, '+2348031234568'), 'coming');
        $this->reply($this->add('Bisi Bello', null, '+12025550123'), 'coming');
        $dayo = $this->add('Dayo Ade', null, '+447700900004');
        $this->reply($dayo, 'coming');
        self::service(WhatsAppConsents::class)->byHost(self::em()->find(Guest::class, $dayo) ?? self::fail('no guest'), self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), WhatsAppConsentHow::InPerson);
        self::em()->clear();
        $this->as('PUT', $this->beforePath() . '/texts', ['on' => true]);
        $spent = $this->spent();
        $figure = Type\positive_int()->coerce($this->row('beforeYouCome')['textsCredits']);

        $this->sendAt(self::BEFORE_DAY);

        self::assertSame(['+12025550123', '+2348031234568'], $this->texted(), 'a US and a Nigerian text, and Dayo on WhatsApp');
        self::assertCount(1, self::service(RecordingWhatsAppSender::class)->templates);
        $whatsApp = WhatsAppMeteredUse::of('+447700900004', self::service(WhatsAppNoticeTemplate::class)->category) ?? self::fail('no WhatsApp price');
        self::assertSame($figure, $this->spent() - $spent + self::service(UnitPricer::class)->credits($whatsApp));

        $this->as('PUT', $this->beforePath() . '/texts', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($this->row('beforeYouCome')['textsCredits'], 'switching back on would send nothing');
    }

    #[Test]
    public function beforeYouComeLeavesOutAGuestWithNoEmailItsCatchUpAlreadyTexted(): void
    {
        $this->reply($this->add('Funke Ade', null, '+2348031234568'), 'coming');

        $this->sendAt(self::BEFORE_DAY);
        self::assertSame([], $this->texted());
        Type\positive_int()->coerce($this->row('beforeYouCome')['textsCredits']);

        $this->as('PUT', $this->beforePath() . '/texts', ['on' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->work();
        self::assertSame(['+2348031234568'], $this->texted(), 'the catch-up texts Funke');

        $this->as('PUT', $this->beforePath() . '/texts', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertNull($this->row('beforeYouCome')['textsCredits'], 'switching back on would send nothing');
    }

    #[Test]
    public function aGuestDueBothOnTheDayBeforeIsCountedOnceUnderBeforeYouComeWithItsTextsOnAndUnderRemindersWithThemOff(): void
    {
        $course = $this->as('POST', '/api/events/' . $this->eventId . '/menu/courses', ['name' => 'Main', 'servedAt' => null]);
        self::assertSame(201, $this->statusCode(), Json\encode($course));
        $courseId = Type\string()->coerce($course['courseId'] ?? null);
        $this->as('POST', '/api/events/' . $this->eventId . '/menu/courses/' . $courseId . '/dishes', ['name' => 'Jollof rice', 'containsNone' => true, 'onlyForEvent' => true]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $this->as('PUT', '/api/events/' . $this->eventId . '/menu/courses/' . $courseId, ['name' => 'Main', 'answer' => 'choose', 'skippable' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::connection()->executeStatement('UPDATE menu_courses SET choose_by = :day WHERE id = :id', ['day' => '2026-12-19', 'id' => $courseId]);
        $funke = $this->add('Funke Ade', null, '+2348031234568');
        $this->invite(['sms']);
        $this->reply($funke, 'coming');

        $remindersOff = Type\positive_int()->coerce($this->row('reminders')['textsCredits']);
        $beforeOff = Type\nullable(Type\positive_int())->coerce($this->row('beforeYouCome')['textsCredits']) ?? 0;
        $this->as('PUT', $this->beforePath() . '/texts', ['on' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $remindersOn = Type\positive_int()->coerce($this->row('reminders')['textsCredits']);
        $beforeOn = Type\positive_int()->coerce($this->row('beforeYouCome')['textsCredits']);

        self::assertLessThan($remindersOff, $remindersOn, 'texted by Before you come on the 18th, her meals reminder that day is not counted again');
        self::assertSame($beforeOn - $beforeOff, $remindersOff - $remindersOn, 'off, the figure is what switching on adds');
        self::assertSame($remindersOff + $beforeOff, $remindersOn + $beforeOn, 'the rows add up to what the messages will take, either way');
    }

    /** @param list<string> $guestIds
     * @return array<string, mixed> */
    private function again(array $guestIds): array
    {
        $check = $this->as('POST', '/api/events/' . $this->eventId . '/messages/check', ['kind' => 'invitation', 'audience' => 'chosen', 'guestIds' => $guestIds, 'channels' => ['email', 'sms'], 'again' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($check));

        return $check;
    }

    /** Lengthens the event's name until each guest's reply reminder takes the parts asked, in their own language. */
    private function nameEventSoTheReminderIs(int $parts, string $guestId, int $otherParts, string $otherId): void
    {
        foreach (Vec\range(0, 220) as $extra) {
            self::connection()->executeStatement('UPDATE events SET name = :name WHERE id = :id', ['name' => "Amara and Tobi's wedding" . Str\repeat(' x', $extra), 'id' => $this->eventId]);
            self::em()->clear();
            $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
            $guest = self::em()->find(Guest::class, $guestId) ?? self::fail('no guest');
            $other = self::em()->find(Guest::class, $otherId) ?? self::fail('no guest');
            $reminder = self::service(AnswerReminder::class);
            $one = SmsSegmentCounter::count($reminder->smsText($event, $guest, [AnswerDue::Reply], Type\string()->coerce($guest->getMobile()), GuestLanguage::forMessage($guest), false))->parts;
            $two = SmsSegmentCounter::count($reminder->smsText($event, $other, [AnswerDue::Reply], Type\string()->coerce($other->getMobile()), GuestLanguage::forMessage($other), false))->parts;

            if ($parts === $one && $otherParts === $two) {
                return;
            }
        }

        self::fail('no name gives those parts');
    }

    /** @param list<string> $channels
     * @return array<string, mixed> */
    private function check(array $channels): array
    {
        $check = $this->as('POST', '/api/events/' . $this->eventId . '/messages/check', ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => [['type' => 'notInvited']], 'channels' => $channels]);
        self::assertSame(200, $this->statusCode(), Json\encode($check));

        return $check;
    }

    /** @param list<string> $channels */
    private function invite(array $channels): void
    {
        $sent = $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => [['type' => 'notInvited']], 'channels' => $channels]);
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

    /** @return list<string> */
    private function texted(): array
    {
        return Vec\sort(Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): string => $one['to']));
    }

    private function beforePath(): string
    {
        return '/api/events/' . $this->eventId . '/automatic-messages/before-you-come';
    }

    private function add(string $name, ?string $email, ?string $mobile = null): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        $this->setMobile($id, $mobile);

        return $id;
    }

    private function setMobile(string $guestId, ?string $mobile): void
    {
        self::connection()->executeStatement('UPDATE guests SET mobile = :mobile WHERE id = :id', ['mobile' => $mobile, 'id' => $guestId]);
        self::em()->clear();
    }

    private function reply(string $guestId, string $reply): void
    {
        self::connection()->executeStatement('UPDATE guests SET reply = :reply, replied_at = NOW() WHERE id = :id OR host_id = :id', ['reply' => $reply, 'id' => $guestId]);
        self::em()->clear();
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

    private function setCredits(int $credits): void
    {
        self::connection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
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
        self::connection()->executeStatement('UPDATE events SET answer_reminder_texts = true WHERE id = :id', ['id' => $id]);

        return $id;
    }

    private static function connection(): Connection
    {
        return self::service(Connection::class);
    }

    /** @param array<string, mixed>|null $body
     * @return array<string, mixed> */
    private function as(string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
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
