<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Guest\Reminder\AnswerReminder;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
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
use App\Enum\EventRole;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\WhatsAppCategory;
use App\Enum\WhatsAppConsentHow;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** Reminders to answer by WhatsApp, a setting of its own that the host ticks in the invitation's check or on its own switch (sc-181859). */
final class ReminderWhatsAppTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array REPLY_DAYS = ['2026-12-05T10:00:00Z', '2026-12-11T10:00:00Z'];

    private const string TEMPLATE = 'soirely_guest_reminder_page';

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
    public function aGuestInvitedByWhatsAppIsEmailedUntilTheHostSwitchesItOnAndThenGetsThePageOnlyTemplate(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001', agreed: true);
        $this->invite(['email', 'whatsapp']);
        $row = $this->row('reminders');
        self::assertFalse($row['whatsApp'], 'off for every event');
        self::assertFalse($row['texts'], 'the SMS setting is its own');
        $off = Type\positive_int()->coerce($row['whatsAppCredits']);

        $this->sendAt(self::REPLY_DAYS[0]);
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertCount(1, self::service(RecordingEmailSender::class)->sent);

        $this->switchWhatsApp(true);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertTrue($this->row('reminders')['whatsApp']);
        self::assertFalse($this->row('reminders')['texts'], 'switching WhatsApp leaves SMS as it was');
        $on = Type\positive_int()->coerce($this->row('reminders')['whatsAppCredits']);
        self::assertLessThan($off, $on, 'one day fewer is left');

        $this->sendAt(self::REPLY_DAYS[1]);

        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(1, $templates);
        self::assertSame(self::TEMPLATE, $templates[0]['message']->name);
        self::assertSame(['Funmi Adeyemi', "Amara and Tobi's wedding", 'December 19, 2026', 'your answer'], $templates[0]['message']->body);
        self::assertSame((self::em()->find(Guest::class, $ada) ?? self::fail('no guest'))->getLinkToken(), $templates[0]['message']->button, 'its one button opens her page');
        self::assertCount(1, self::service(RecordingEmailSender::class)->sent, 'her email still goes, as an invitation channel');
        self::assertSame(0, $this->row('reminders')['whatsAppCredits'], 'nothing is left to spend');
        self::assertSame(
            [['guests.answer_reminder_whatsapp_switched', '{"answerReminderWhatsApp":[false,true]}']],
            self::connection()->fetchAllNumeric("SELECT action, changes::text FROM audit_entries WHERE action = 'guests.answer_reminder_whatsapp_switched'"),
        );
    }

    /** @return iterable<string, array{?WhatsAppCategory, bool}> */
    public static function approvals(): iterable
    {
        yield 'approved as Utility' => [WhatsAppCategory::Utility, true];
        yield 'approved as Marketing' => [WhatsAppCategory::Marketing, false];
        yield 'not approved, paused or disabled' => [null, false];
    }

    #[Test]
    #[DataProvider('approvals')]
    public function aGuestWithNoEmailGetsItOnlyWhileTheTemplateIsUtilityInTheirLanguage(?WhatsAppCategory $approved, bool $sent): void
    {
        self::service(RecordingWhatsAppSender::class)->approved[self::TEMPLATE] = [
            ...null === $approved ? [] : ['en' => $approved],
            'es' => WhatsAppCategory::Utility,
        ];
        $bisi = $this->add('Bisi Bello', null, '+447700900002', agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        self::assertTrue($this->row('reminders')['whatsApp']);

        $this->sendAt(self::REPLY_DAYS[0]);

        self::assertCount($sent ? 1 : 0, self::service(RecordingWhatsAppSender::class)->templates, 'Utility in another language does not qualify');
        self::assertSame(
            $sent ? [['whatsapp', 'sent', null]] : [['email', 'failed', 'no_address']],
            self::connection()->fetchAllNumeric('SELECT channel, status, not_sent_reason FROM notification_deliveries WHERE type = :type AND recipient_id = :bisi', ['type' => AnswerReminder::NAME, 'bisi' => $bisi]),
            'otherwise All messages lists her with No email address',
        );
    }

    #[Test]
    public function aGuestBothPaidChannelsReachGetsOneWhatsAppMessageAndNoText(): void
    {
        $this->add('Chidi Eze', 'chidi@example.test', '+447700900003', agreed: true);
        $this->invite(['email', 'sms', 'whatsapp'], ['remindersBySms' => true, 'remindersByWhatsApp' => true]);
        self::assertNull($this->row('reminders')['textsCredits'], 'the SMS figure counts only the texts it would send');

        $this->sendAt(self::REPLY_DAYS[0]);

        self::assertCount(1, self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function aNumberGivenAfterAnEmailOnlyInvitationIsNeverRemindedByWhatsApp(): void
    {
        $dayo = $this->add('Dayo Ade', 'dayo@example.test');
        $this->invite(['email']);
        self::connection()->executeStatement('UPDATE guests SET mobile = :mobile WHERE id = :id', ['mobile' => '+447700900004', 'id' => $dayo]);
        $this->agree($dayo);
        $this->switchWhatsApp(true);
        self::assertSame(0, $this->row('reminders')['whatsAppCredits']);

        $this->sendAt(self::REPLY_DAYS[0]);

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
    }

    #[Test]
    public function theCheckOffersTheBoxWithItsFigureAndTheGuestsWhoWouldMissItThenTheFigureAlone(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test', '+447700900005', agreed: true);
        $this->invite(['email', 'whatsapp']);
        $earlier = Type\positive_int()->coerce($this->row('reminders')['whatsAppCredits']);
        $this->add('Funke Ade', null, '+447700900006', agreed: true);
        $this->add('Gbenga Ola', 'gbenga@example.test');

        $offer = Type\shape(['credits' => Type\positive_int(), 'noEmail' => Type\int(), 'on' => Type\bool()])->coerce($this->check(['email', 'whatsapp'])['remindersWhatsApp']);
        self::assertGreaterThan($earlier, $offer['credits'], 'Emeka, invited by WhatsApp earlier, is counted with this send\'s Funke');
        self::assertSame(1, $offer['noEmail'], 'Funke');
        self::assertFalse($offer['on']);
        self::assertNull($this->check(['email'])['remindersWhatsApp'], 'no box when the send goes by WhatsApp to nobody');

        $this->invite(['email', 'whatsapp'], ['remindersByWhatsApp' => true]);
        self::assertTrue($this->row('reminders')['whatsApp']);
        $this->add('Hauwa Musa', 'hauwa@example.test', '+447700900007', agreed: true);
        self::assertTrue(Type\shape(['on' => Type\bool()], true)->coerce($this->check(['email', 'whatsapp'])['remindersWhatsApp'])['on'], 'once on, the figure shows alone');
    }

    #[Test]
    public function switchingOffWithAMessageWaitingForCreditsEmailsItInstead(): void
    {
        $this->add('Ifeoma Okafor', 'ifeoma@example.test', '+447700900008', agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        self::connection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = 0 WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        );
        $this->sendAt(self::REPLY_DAYS[0]);
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame([], self::service(RecordingEmailSender::class)->sent, 'invited by WhatsApp alone, she waits for credits');

        $this->switchWhatsApp(false);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->work();

        self::assertCount(1, self::service(RecordingEmailSender::class)->sent, 'the email fallback, once');
        self::assertSame(
            [['email', 'sent']],
            self::connection()->fetchAllNumeric('SELECT channel, status FROM notification_deliveries WHERE type = :type', ['type' => AnswerReminder::NAME]),
        );
    }

    #[Test]
    public function theSwitchIsRefused403WithoutMessagesManageAnd409WhileADraft(): void
    {
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);
        $card = $this->as('GET', '/api/events/' . $this->eventId . '/automatic-messages', user: $viewer);
        self::assertSame(200, $this->statusCode(), Json\encode($card));
        $this->switchWhatsApp(true, $viewer);
        self::assertSame(403, $this->statusCode());
        self::assertFalse($this->row('reminders')['whatsApp']);

        $draftId = $this->draft('Draft');
        $this->as('PUT', '/api/events/' . $draftId . '/automatic-messages/reminders/whatsapp', ['on' => true]);
        self::assertSame(409, $this->statusCode());
        self::assertFalse((self::em()->find(Event::class, $draftId) ?? self::fail('no draft'))->whatsAppsAnswerReminders());
    }

    #[Test]
    public function withTheMainSwitchOffASavedAskStillDueKeepsTheSwitchItsNoticeAndItsFigure(): void
    {
        $jide = $this->add('Jide Ojo', 'jide@example.test', '+447700900009', agreed: true);
        $this->invite(['email', 'whatsapp']);
        self::connection()->executeStatement("UPDATE guests SET reply = 'maybe', replied_at = NOW(), ask_again = 'on', ask_again_on = '2026-12-05' WHERE id = :id", ['id' => $jide]);
        self::em()->clear();
        $this->as('PUT', '/api/events/' . $this->eventId . '/automatic-messages/reminders', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $row = $this->row('reminders');
        self::assertSame([['date' => '2026-12-05', 'count' => 1]], $row['savedAsks']);
        self::assertGreaterThan(0, $row['whatsAppCredits']);

        $this->switchWhatsApp(true);
        $this->sendAt(self::REPLY_DAYS[0]);

        self::assertCount(1, self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame('your answer if you know now', self::service(RecordingWhatsAppSender::class)->templates[0]['message']->body[3]);
    }

    private function agree(string $guest): void
    {
        self::service(WhatsAppConsents::class)->byHost(self::em()->find(Guest::class, $guest) ?? self::fail('no guest'), self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), WhatsAppConsentHow::InPerson);
        self::em()->clear();
    }

    private function switchWhatsApp(bool $on, ?User $user = null): void
    {
        $this->as('PUT', '/api/events/' . $this->eventId . '/automatic-messages/reminders/whatsapp', ['on' => $on], $user);
    }

    private function draft(string $name): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2026-12-19T16:00', 'endsAt' => '2026-12-20T02:00', 'timeZone' => 'Europe/London', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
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
     * @param array<string, mixed> $more
     * A WhatsApp invitation marks its guest invited once Meta reports it delivered, as here. */
    private function invite(array $channels, array $more = []): void
    {
        $sent = $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => [['type' => 'notInvited']], 'channels' => $channels, ...$more]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->work();
        self::connection()->executeStatement(
            "UPDATE guests SET invited_at = NOW(), invitation_method = 'soirelyMessage' WHERE invited_at IS NULL AND id::text IN (SELECT recipient_id::text FROM notification_deliveries WHERE channel = 'whatsapp' AND status = 'sent')",
        );
        self::em()->clear();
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

    private function add(string $name, ?string $email, ?string $mobile = null, bool $agreed = false): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE guests SET mobile = :mobile WHERE id = :id', ['mobile' => $mobile, 'id' => $id]);
        self::em()->clear();

        if ($agreed) {
            $this->agree($id);
        }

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
