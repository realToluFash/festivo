<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Guest\Reminder\AnswerReminder;
use App\Domain\Guest\Reminder\AnswerReminders;
use App\Domain\Messaging\EmailSuppressions;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\GuestChannel;
use App\Enum\GuestSuppressionReason;
use App\Enum\MailProviderReport;
use App\Enum\NotificationAudienceKind;
use App\Enum\WhatsAppConsentHow;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-112821: Reminders to answer go on the channels each guest's invitation went by, or by email when none is left, and their texts wait for 09:00 the guest's time. */
final class AnswerReminderChannelsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    /** 7 days before replies close on Saturday 12 December 2026, at 10:00 in London. */
    private const string FIRST_DAY = '2026-12-05T10:00:00Z';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-11-20T10:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->setCredits(100000);
        $this->eventId = $this->live();
    }

    #[Test]
    public function eachGuestIsRemindedOnTheChannelsTheirInvitationWentByAndNeverOnANumberGivenLater(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test');
        $bisi = $this->add('Bisi Bello', 'bisi@example.test', '+447700900002');
        $chidi = $this->add('Chidi Eze', 'chidi@example.test', '+447700900003');
        $this->invite([$ada], ['email']);
        $this->invite([$bisi], ['email', 'sms']);
        $this->invite([$chidi], ['sms']);
        $this->setMobile($ada, '+447700900001');

        $this->remindAt(self::FIRST_DAY);

        self::assertSame(['ada@example.test', 'bisi@example.test'], $this->emailed());
        self::assertSame(['+447700900002', '+447700900003'], $this->texted());
        self::assertSame(
            "Funmi Adeyemi: Bisi Bello, can you come to Amara and Tobi's wedding on December 19, 2026? Please reply by December 12, 2026 at https://app.soirely.test/i/" . $this->token($bisi),
            $this->textTo('+447700900002'),
            'the invitation was its first text, so no stop line',
        );
        self::assertSame(
            [['line' => 'guests', 'texts' => 2], ['line' => 'reminders', 'texts' => 2]],
            self::connection()->fetchAllAssociative("SELECT line, COUNT(*)::int AS texts FROM usage_records WHERE kind = 'sms' GROUP BY line ORDER BY line"),
            'the invitations under Messages to guests, the reminders under Reminders to answer (sc-134121)',
        );

        self::connection()->executeStatement('DELETE FROM scheduled_notifications');
        self::assertSame(
            ['guests', 'guests', 'reminders', 'reminders'],
            self::connection()->fetchFirstColumn("SELECT line FROM usage_records WHERE kind = 'sms' ORDER BY line"),
            'a message keeps its line once what it was sent for is gone, never moving to Other',
        );
    }

    #[Test]
    public function aStoppedChannelIsSkippedWithWhyAndEmailTakesOverOnlyWhenNoInvitationChannelIsLeft(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        $bisi = $this->add('Bisi Bello', 'bisi@example.test', '+447700900002');
        $chidi = $this->add('Chidi Eze', 'chidi@example.test', '+447700900003');
        $dayo = $this->add('Dayo Ade', null, '+447700900004');
        $this->invite([$ada], ['email']);
        $this->invite([$bisi], ['email', 'sms']);
        $this->invite([$chidi, $dayo], ['sms']);
        $suppressions = self::service(GuestSuppressions::class);
        $suppressions->suppress($this->organisation->getId(), GuestChannel::Email, 'ada@example.test', GuestSuppressionReason::Unsubscribed);

        foreach (['+447700900002', '+447700900003', '+447700900004'] as $number) {
            $suppressions->suppress($this->organisation->getId(), GuestChannel::Texts, $number, GuestSuppressionReason::Unsubscribed);
        }

        $this->remindAt(self::FIRST_DAY);

        self::assertSame(['bisi@example.test', 'chidi@example.test'], $this->emailed());
        self::assertSame([], $this->texted());
        self::assertSame([
            $ada => [['email', 'failed', 'unsubscribed']],
            $bisi => [['email', 'sent', null], ['sms', 'failed', 'opted_out']],
            $chidi => [['sms', 'failed', 'opted_out'], ['email', 'sent', null]],
            $dayo => [['sms', 'failed', 'opted_out'], ['email', 'failed', 'no_address']],
        ], $this->deliveries());
    }

    #[Test]
    public function anAnswerReminderSkipsTheStoppedEmailAndStillSendsTheInvitationChannelText(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        $this->invite([$ada], ['email', 'sms']);
        self::service(EmailSuppressions::class)->suppress('ada@example.test', MailProviderReport::Complained);

        $this->remindAt(self::FIRST_DAY);

        self::assertSame([], $this->emailed());
        self::assertSame(['+447700900001'], $this->texted());
        self::assertSame([$ada => [['email', 'failed', 'complained'], ['sms', 'sent', null]]], $this->deliveries());
    }

    #[Test]
    public function aGuestWhoseInvitationWentByWhatsAppAloneIsRemindedByEmail(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        $this->invite([$ada], ['email']);
        self::connection()->executeStatement("UPDATE notification_deliveries SET channel = 'whatsapp', address = '+447700900001' WHERE recipient_id = :guest", ['guest' => $ada]);

        $this->remindAt(self::FIRST_DAY);

        self::assertSame(['ada@example.test'], $this->emailed());
        self::assertSame([], $this->texted());
    }

    #[Test]
    public function aGuestMarkedInvitedByHandWithANumberAndWhatsAppConsentIsRemindedByEmailAlone(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $consents = self::service(WhatsAppConsents::class);
        $consents->byHost(self::em()->find(Guest::class, $ada) ?? self::fail('no guest'), $owner, WhatsAppConsentHow::InPerson);
        self::em()->clear();
        self::assertNotNull($consents->inForce(self::em()->find(Guest::class, $ada) ?? self::fail('no guest')));
        $this->as('PUT', '/api/events/' . $this->eventId . '/guests/' . $ada . '/invitation', ['how' => 'whatsapp']);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->remindAt(self::FIRST_DAY);

        self::assertSame(['ada@example.test'], $this->emailed());
        self::assertSame([], $this->texted());
        self::assertSame([$ada => [['email', 'sent', null]]], $this->deliveries());
    }

    #[Test]
    public function aTextDueAt21TheirTimeWaitsFor09WhileTheEmailGoesAt10(): void
    {
        self::connection()->executeStatement(<<<'SQL'
            INSERT INTO catalogue_versions (id, part, name, terms, note, published_by, published_at, effective_from)
            SELECT gen_random_uuid(), part, 'sc-112821 test', jsonb_set(terms, '{sms_per_segment,AU}', '7'), note, published_by, '2026-11-19 00:00:00', '2026-11-19 00:00:00'
            FROM catalogue_versions WHERE part = 'unit_costs' ORDER BY effective_from DESC LIMIT 1
            SQL);
        self::service(Catalogue::class)->forget();
        $ada = $this->add('Ada Obi', 'ada@example.test', '+61291234567');
        self::mockTime(new DateTimeImmutable('2026-11-20T23:00:00Z'));
        $this->invite([$ada], ['email', 'sms']);

        $this->remindAt(self::FIRST_DAY);

        self::assertSame(['ada@example.test'], $this->emailed());
        self::assertSame([], $this->texted());
        self::assertSame('2026-12-05 22:00:00', self::connection()->fetchOne("SELECT to_char(next_attempt_at, 'YYYY-MM-DD HH24:MI:SS') FROM notification_deliveries WHERE type = :type AND channel = 'sms'", ['type' => AnswerReminder::NAME]));

        self::assertContains(['channel' => 'sms', 'state' => 'queued', 'held' => null, 'waitsForMorning' => true], Vec\map(
            self::rows($this->send('2026-12-05')['deliveries'] ?? null),
            static fn (array $one): array => Dict\select_keys($one, ['channel', 'state', 'held', 'waitsForMorning']),
        ));

        $this->remindAt('2026-12-05T21:59:00Z');
        self::assertSame([], $this->texted());

        $this->remindAt('2026-12-05T22:00:00Z');
        self::assertSame(['+61291234567'], $this->texted());
        self::assertSame([], $this->emailed(), 'the email went once, at 10:00');
    }

    #[Test]
    public function aTextHeldForCreditsGoesWhenTheyReturnAndOneHeldPastTheReplyByDateIsNotSentTooLate(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        $this->invite([$ada], ['email', 'sms']);
        $this->setCredits(0);

        $this->remindAt(self::FIRST_DAY);

        self::assertSame(['ada@example.test'], $this->emailed(), 'the email goes whatever the credits');
        self::assertSame([], $this->texted());
        self::assertSame(['pending', 'credits'], $this->sms('2026-12-05'));

        $this->setCredits(100000);
        $this->remindAt('2026-12-05T10:02:00Z');
        self::assertSame(['+447700900001'], $this->texted());

        $this->setCredits(0);
        $this->remindAt('2026-12-11T10:00:00Z');
        self::assertSame(['pending', 'credits'], $this->sms('2026-12-11'));

        $this->setCredits(100000);
        $this->remindAt('2026-12-13T00:01:00Z');
        self::assertSame([], $this->texted());
        self::assertSame(['too_late', null], $this->sms('2026-12-11'));
        self::assertContains(['guestId' => $ada, 'channel' => 'sms', 'state' => 'not_sent', 'reason' => 'too_late'], Vec\map(
            self::rows($this->send('2026-12-11')['deliveries'] ?? null),
            static fn (array $one): array => Dict\select_keys($one, ['guestId', 'channel', 'state', 'reason']),
        ));
    }

    #[Test]
    public function aHeldTextLapsesWhenRepliesCloseInTheEventsZoneNotAtThatClockTimeInUtc(): void
    {
        $this->eventId = $this->live('Australia/Adelaide');
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        self::mockTime(new DateTimeImmutable('2026-11-21T09:00:00Z'));
        $this->invite([$ada], ['email', 'sms']);
        $this->setCredits(0);

        $this->remindAt('2026-12-10T23:30:00Z');
        self::assertSame(['ada@example.test'], $this->emailed(), 'the email goes at 10:00 in Adelaide');
        $this->remindAt('2026-12-11T09:00:00Z');
        self::assertSame(['pending', 'credits'], $this->sms('2026-12-11'));
        self::assertSame('2026-12-12 13:29:59', self::connection()->fetchOne(
            "SELECT to_char(send_by, 'YYYY-MM-DD HH24:MI:SS') FROM notification_deliveries WHERE type = :type AND channel = 'sms' AND source_id = :source",
            ['type' => AnswerReminder::NAME, 'source' => $this->eventId . ':2026-12-11'],
        ), 'replies close at 23:59:59 in Adelaide, 13:29:59 UTC');

        $this->setCredits(100000);
        $this->remindAt('2026-12-12T13:30:30Z');
        self::assertSame([], $this->texted());
        self::assertSame(['too_late', null], $this->sms('2026-12-11'));
        self::assertContains(['guestId' => $ada, 'channel' => 'sms', 'state' => 'not_sent', 'reason' => 'too_late'], Vec\map(
            self::rows($this->send('2026-12-11')['deliveries'] ?? null),
            static fn (array $one): array => Dict\select_keys($one, ['guestId', 'channel', 'state', 'reason']),
        ));
    }

    #[Test]
    public function theOrganisationsFirstTextToANumberEndsWithHowToStop(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test', '+2348031234567');
        $this->invite([$ada, $emeka], ['sms']);
        $this->setMobile($ada, '+447700900011');
        $this->setMobile($emeka, '+2348031234568');

        $this->remindAt(self::FIRST_DAY);

        self::assertStringEndsWith("\nReply STOP to opt out.", $this->textTo('+447700900011'));
        self::assertMatchesRegularExpression('~\nStop texts: https://app.soirely.test/your-messages/texts#\S+$~', $this->textTo('+2348031234568'));
        self::assertSame('Soirely', $this->sent('+2348031234568')['from']);
    }

    #[Test]
    public function theNotSureAskByTextWithAndWithoutAReplyByDate(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        $this->invite([$ada], ['sms']);
        self::connection()->executeStatement("UPDATE guests SET reply = 'maybe' WHERE id = :id", ['id' => $ada]);

        $this->remindAt('2026-12-09T10:00:00Z');
        self::assertSame(
            "Funmi Adeyemi: Ada Obi, you were not sure yet about Amara and Tobi's wedding on December 19, 2026. If you know now, please reply by December 12, 2026 at https://app.soirely.test/i/" . $this->token($ada),
            $this->textTo('+447700900001'),
        );

        self::mockTime(new DateTimeImmutable('2026-12-04T12:00:00Z'));
        self::connection()->executeStatement('UPDATE events SET reply_by = NULL WHERE id = :id', ['id' => $this->eventId]);
        self::em()->clear();
        self::service(AnswerReminders::class)->plan(self::em()->find(Event::class, $this->eventId) ?? self::fail('no event'));
        self::em()->flush();

        $this->remindAt(self::FIRST_DAY);
        self::assertSame(
            "Funmi Adeyemi: Ada Obi, you were not sure yet about Amara and Tobi's wedding on December 19, 2026. If you know now, please reply at https://app.soirely.test/i/" . $this->token($ada),
            $this->textTo('+447700900001'),
        );
    }

    #[Test]
    public function severalThingsOwedGoInOneTextListedInTheGuestsLanguage(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001', unnamed: 1);
        $this->invite([$ada], ['sms']);
        self::connection()->executeStatement("UPDATE guests SET reply = 'coming' WHERE id = :id OR host_id = :id", ['id' => $ada]);

        $this->remindAt(self::FIRST_DAY);

        self::assertSame(
            "Funmi Adeyemi: Ada Obi, Amara and Tobi's wedding on December 19, 2026: we still need the names of the people coming with you. https://app.soirely.test/i/" . $this->token($ada),
            $this->textTo('+447700900001'),
        );
    }

    #[Test]
    public function aSpanishGuestsTextDatesCarryNoWeekdayAndStayGsm7WhileTheEmailKeepsIt(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        self::connection()->executeStatement("UPDATE guests SET language = 'es' WHERE id = :id", ['id' => $ada]);
        $this->invite([$ada], ['email', 'sms']);

        $this->remindAt(self::FIRST_DAY);
        $text = $this->textTo('+447700900001');

        self::assertStringContainsString('12 de diciembre de 2026', $text);
        self::assertStringNotContainsString('sábado', $text);
        self::assertFalse(SmsSegmentCounter::count($text)->unicode);
        self::assertStringContainsString('sábado, 12 de diciembre de 2026', $this->emailTo('ada@example.test'));
    }

    #[Test]
    public function aDaysEmailAndTextAreOneOfTheFourAndTheSendNamesBothChannelsAndCountsAGuestOnce(): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        $bisi = $this->add('Bisi Bello', 'bisi@example.test');
        $this->invite([$ada], ['email', 'sms']);
        $this->invite([$bisi], ['email']);

        $this->remindAt(self::FIRST_DAY);

        self::assertSame(['ada@example.test', 'bisi@example.test'], $this->emailed());
        self::assertSame(['+447700900001'], $this->texted());
        $row = self::rows($this->as('GET', '/api/events/' . $this->eventId . '/messages')['automatic'] ?? null)[0] ?? self::fail('no send');
        self::assertSame([['email', 'sms'], 0, 2], [$row['channels'], $row['reached'], $row['deliveries']]);
        $send = $this->send('2026-12-05');
        self::assertSame(['email', 'sms'], $send['channels'] ?? null);
        self::assertSame(0, $send['reached'] ?? null);
        self::assertSame(1, self::connection()->fetchOne('SELECT COUNT(DISTINCT source_id) FROM notification_deliveries WHERE type = :type AND recipient_id = :guest', ['type' => AnswerReminder::NAME, 'guest' => $ada]));
    }

    /** @return array<string, mixed> the day's send, opened */
    private function send(string $day): array
    {
        $send = $this->as('GET', '/api/events/' . $this->eventId . '/messages/automatic/reminders/' . $day);
        self::assertSame(200, $this->statusCode(), Json\encode($send));

        return Type\dict(Type\string(), Type\mixed())->coerce($send['send'] ?? null);
    }

    /**
     * @param list<string> $guestIds
     * @param list<string> $channels
     */
    private function invite(array $guestIds, array $channels): void
    {
        $sent = $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['kind' => 'invitation', 'audience' => 'chosen', 'guestIds' => $guestIds, 'channels' => $channels]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->work();
        self::service(RecordingEmailSender::class)->sent = [];
        self::service(RecordingTextMessageSender::class)->sent = [];
    }

    private function remindAt(string $at): void
    {
        self::service(RecordingEmailSender::class)->sent = [];
        self::service(RecordingTextMessageSender::class)->sent = [];
        self::mockTime(new DateTimeImmutable($at));
        $this->work();
    }

    /** @return list<string> */
    private function emailed(): array
    {
        return Vec\sort(Vec\map(
            Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => NotificationAudienceKind::Guest === $sent['recipient']->kind),
            static fn (array $sent): string => (string) $sent['recipient']->emailAddress,
        ));
    }

    /** @return list<string> */
    private function texted(): array
    {
        return Vec\sort(Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): string => $one['to']));
    }

    /** @return array<string, mixed> */
    private function sent(string $number): array
    {
        return Iter\first(Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): bool => $number === $one['to'])) ?? self::fail('No text to ' . $number);
    }

    private function textTo(string $number): string
    {
        return Type\string()->coerce($this->sent($number)['body']);
    }

    private function emailTo(string $address): string
    {
        foreach (self::service(RecordingEmailSender::class)->sent as $sent) {
            if ($address === $sent['recipient']->emailAddress) {
                return $sent['notification']->body;
            }
        }

        self::fail('No email to ' . $address);
    }

    /** @return array{?string, ?string} the day's text's status and what holds it */
    private function sms(string $day): array
    {
        $row = self::connection()->fetchAssociative(
            "SELECT status, held FROM notification_deliveries WHERE type = :type AND channel = 'sms' AND source_id = :source",
            ['type' => AnswerReminder::NAME, 'source' => $this->eventId . ':' . $day],
        ) ?: self::fail('no text for ' . $day);

        return [Type\nullable(Type\string())->coerce($row['status']), Type\nullable(Type\string())->coerce($row['held'])];
    }

    /** @return array<string, list<array{string, string, ?string}>> each guest's reminder deliveries, in the order they were written */
    private function deliveries(): array
    {
        $rows = self::connection()->fetchAllAssociative(
            'SELECT recipient_id, channel, status, not_sent_reason FROM notification_deliveries WHERE type = :type ORDER BY created_at, id',
            ['type' => AnswerReminder::NAME],
        );
        $by = [];

        foreach ($rows as $row) {
            $by[Type\string()->coerce($row['recipient_id'])][] = [Type\string()->coerce($row['channel']), Type\string()->coerce($row['status']), Type\nullable(Type\string())->coerce($row['not_sent_reason'])];
        }

        return $by;
    }

    private function add(string $name, ?string $email, ?string $mobile = null, int $unnamed = 0): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email, 'companions' => Vec\fill(Type\uint()->coerce($unnamed), ['fullName' => null])]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];

        if (null !== $mobile) {
            $this->setMobile($id, $mobile);
        }

        self::em()->clear();

        return $id;
    }

    private function setMobile(string $guestId, string $mobile): void
    {
        self::em()->clear();
        (self::em()->find(Guest::class, $guestId) ?? self::fail('no guest'))->setMobile($mobile);
        self::em()->flush();
        self::em()->clear();
    }

    private function token(string $guestId): string
    {
        return (string) (self::em()->find(Guest::class, $guestId) ?? self::fail('no guest'))->getLinkToken();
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

    private function live(string $timeZone = 'Europe/London'): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => "Amara and Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2026-12-19T16:00', 'endsAt' => '2026-12-20T02:00', 'timeZone' => $timeZone, 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE events SET hosts = :hosts, reply_by = :replyBy WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'replyBy' => '2026-12-12', 'id' => $id]);
        self::em()->clear();
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::connection()->executeStatement('UPDATE events SET answer_reminder_texts = true WHERE id = :id', ['id' => $id]);

        return $id;
    }

    /** @return list<array<string, mixed>> */
    private static function rows(mixed $rows): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($rows);
    }

    private static function connection(): Connection
    {
        return self::service(Connection::class);
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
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
