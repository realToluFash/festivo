<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Guest\Reminder\AnswerReminder;
use App\Domain\Guest\Reminder\CreditsWarningChecker;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage;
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
use App\Enum\GuestChannel;
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\GuestSuppressionReason;
use App\Enum\MembershipStatus;
use App\Enum\SeededRole;
use App\Enum\WhatsAppCategory;
use App\Enum\WhatsAppConsentHow;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\LoadsRateCards;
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
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;

/** Reminders to answer by WhatsApp, a setting of its own that the host ticks in the invitation's check or on its own switch (sc-181859). */
final class ReminderWhatsAppTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use LoadsRateCards;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array REPLY_DAYS = ['2026-12-05T10:00:00Z', '2026-12-11T10:00:00Z'];

    private const string TEMPLATE = 'soirely_guest_reminder_page';

    private const string NO_REPLY = 'soirely_guest_reminder_no_reply';

    private const string NOT_SURE = 'soirely_guest_reminder_not_sure_yet';

    private const string ADA = '+447700900001';

    private const string BISI = '+447700900002';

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
    public function aGuestAnEarlierSendTextsIsNotAmongThoseWhoWouldMissIt(): void
    {
        $nkem = $this->add('Nkem Uche', null, '+447700900015', agreed: true);
        $this->invite(['sms'], ['remindersBySms' => true]);
        self::connection()->executeStatement('UPDATE guests SET invited_at = NULL WHERE id = :id', ['id' => $nkem]);
        $this->invite(['whatsapp']);
        self::assertSame(
            [['sms'], ['whatsapp']],
            self::connection()->fetchAllNumeric("SELECT channel FROM notification_deliveries WHERE recipient_id = :id AND status = 'sent' ORDER BY created_at", ['id' => $nkem]),
            'invited last time by text, then by WhatsApp',
        );
        self::assertTrue($this->row('reminders')['texts']);
        $this->add('Funke Ade', null, '+447700900006', agreed: true);

        $offer = Type\shape(['credits' => Type\positive_int(), 'noEmail' => Type\int()], true)->coerce($this->check(['whatsapp'])['remindersWhatsApp']);

        self::assertSame(1, $offer['noEmail'], 'Funke alone: Nkem is still texted every reminder');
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
    public function switchingOffWithAMessageWaitingForCreditsToAGuestWithNoEmailRecordsNoEmailAddress(): void
    {
        $gozie = $this->add('Gozie Nnaji', null, '+447700900018', agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        $this->setCredits(0);
        $this->sendAt(self::REPLY_DAYS[0]);

        $this->switchWhatsApp(false);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->work();

        self::assertSame([], self::service(RecordingEmailSender::class)->sent);
        self::assertSame(
            [['email', 'failed', 'no_address']],
            self::connection()->fetchAllNumeric('SELECT channel, status, not_sent_reason FROM notification_deliveries WHERE type = :type AND recipient_id = :gozie', ['type' => AnswerReminder::NAME, 'gozie' => $gozie]),
            'the same reason as a day fired with WhatsApp already off',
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

    #[Test]
    public function aReplyOnlyReminderHeldForCreditsAndToppedUpAfterRepliesCloseIsNotSentTooLateAndNotCharged(): void
    {
        $this->add('Kemi Bakare', null, '+447700900010', agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        $this->sendAt(self::REPLY_DAYS[0]);
        $this->setCredits(0);
        $this->sendAt(self::REPLY_DAYS[1]);
        self::assertSame(['pending', 'credits', null], $this->whatsApp('2026-12-11'));

        $this->setCredits(100000);
        $this->sendAt('2026-12-13T00:01:00Z');

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame(['too_late', null, 'waited_for_credits'], $this->whatsApp('2026-12-11'), 'All messages shows WhatsApp · Not sent: too late');
        self::assertSame(100000, $this->balance(), 'never charged');
    }

    #[Test]
    public function aCombinedReminderHeldPastRepliesClosingStillGoesForMealsAloneWhilePicksAreOpen(): void
    {
        $this->menu('2026-12-16');
        $lola = $this->add('Lola Ade', null, '+447700900011', agreed: true, unnamed: 1);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        self::connection()->executeStatement("UPDATE guests SET reply = 'coming', replied_at = NOW() WHERE id = :id OR host_id = :id", ['id' => $lola]);
        self::em()->clear();
        $this->sendAt(self::REPLY_DAYS[0]);
        $this->setCredits(0);
        $this->sendAt(self::REPLY_DAYS[1]);
        self::assertSame(['pending', 'credits', null], $this->whatsApp('2026-12-11'));

        $this->setCredits(100000);
        $this->sendAt('2026-12-13T09:00:00Z');

        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(1, $templates);
        self::assertSame('your meal choices', $templates[0]['message']->body[3], 'names closed with replies');
        self::assertSame('sent', $this->whatsApp('2026-12-11')[0]);
    }

    #[Test]
    public function aSavedAskWithNoReplyByDateHeldForCreditsLapsesAtTheEventsStart(): void
    {
        $jide = $this->add('Jide Ojo', null, '+447700900012', agreed: true);
        $this->invite(['whatsapp']);
        self::connection()->executeStatement('UPDATE events SET reply_by = NULL WHERE id = :id', ['id' => $this->eventId]);
        self::connection()->executeStatement("UPDATE guests SET reply = 'maybe', replied_at = NOW(), ask_again = 'on', ask_again_on = '2026-12-18' WHERE id = :id", ['id' => $jide]);
        self::em()->clear();
        $this->as('PUT', '/api/events/' . $this->eventId . '/automatic-messages/reminders', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->switchWhatsApp(true);
        $this->setCredits(0);
        $this->sendAt('2026-12-18T10:00:00Z');
        self::assertSame(['pending', 'credits', null], $this->whatsApp('2026-12-18'));

        $this->setCredits(100000);
        $this->sendAt('2026-12-19T16:00:30Z');

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame(['too_late', null, 'waited_for_credits'], $this->whatsApp('2026-12-18'));
        self::assertSame(100000, $this->balance());
    }

    /** @return iterable<string, array{?string, list<list<?string>>, int}> */
    public static function lapsedApprovals(): iterable
    {
        yield 'with an email address' => ['mo@example.test', [['email', 'sent', null]], 1];
        yield 'with none' => [null, [['email', 'failed', 'no_address']], 0];
    }

    #[Test]
    #[DataProvider('lapsedApprovals')]
    public function aTemplateThatStopsBeingUtilityWhileTheReminderWaitsSendsTheEmailOnceOrRecordsNoEmailAddress(?string $email, array $rows, int $emails): void
    {
        $mo = $this->add('Mo Salami', $email, '+447700900013', agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        $this->setCredits(0);
        $this->sendAt(self::REPLY_DAYS[0]);
        self::assertSame(['pending', 'credits', null], $this->whatsApp('2026-12-05'));

        self::service(RecordingWhatsAppSender::class)->approved[self::TEMPLATE] = ['en' => WhatsAppCategory::Marketing];
        $this->setCredits(100000);
        $this->sendAt('2026-12-05T15:10:00Z');

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertCount($emails, self::service(RecordingEmailSender::class)->sent);
        self::assertSame($rows, self::connection()->fetchAllNumeric('SELECT channel, status, not_sent_reason FROM notification_deliveries WHERE type = :type AND recipient_id = :mo', ['type' => AnswerReminder::NAME, 'mo' => $mo]), 'the same reason as a fan-out without the approval');
    }

    /** @return iterable<string, array{bool, ?string, list<list<?string>>, int}> */
    public static function whatsAppStoppedWhileHeld(): iterable
    {
        foreach (self::lapsedApprovals() as $label => $case) {
            yield 'STOP, ' . $label => [true, ...$case];
            yield 'consent withdrawn, ' . $label => [false, ...$case];
        }
    }

    #[Test]
    #[DataProvider('whatsAppStoppedWhileHeld')]
    public function aGuestWhoseWhatsAppStopsWhileTheReminderWaitsIsEmailedOnceOrRecordedWithNoEmailAddress(bool $stop, ?string $email, array $rows, int $emails): void
    {
        $halima = $this->add('Halima Bello', $email, '+447700900019', agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        $this->setCredits(0);
        $this->sendAt(self::REPLY_DAYS[0]);
        self::assertSame(['pending', 'credits', null], $this->whatsApp('2026-12-05'));

        if ($stop) {
            self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::WhatsApp, '+447700900019', GuestSuppressionReason::OptedOut);
        } else {
            self::connection()->executeStatement('DELETE FROM guest_whatsapp_consents WHERE organisation_id = :organisation', ['organisation' => $this->organisation->getId()->toRfc4122()]);
        }
        $this->setCredits(100000);
        $this->sendAt('2026-12-05T15:10:00Z');

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertCount($emails, self::service(RecordingEmailSender::class)->sent);
        self::assertSame($rows, self::connection()->fetchAllNumeric('SELECT channel, status, not_sent_reason FROM notification_deliveries WHERE type = :type AND recipient_id = :halima', ['type' => AnswerReminder::NAME, 'halima' => $halima]), 'the same as switching WhatsApp off');
        self::assertSame(100000, $this->balance());
    }

    /** @return iterable<string, array{bool}> */
    public static function mainSwitch(): iterable
    {
        yield 'main switch on' => [true];
        yield 'main switch off' => [false];
    }

    #[Test]
    #[DataProvider('mainSwitch')]
    public function theCreditsWarningCountsASavedAsksWhatsAppMessage(bool $main): void
    {
        $jide = $this->add('Jide Ojo', null, '+447700900014', agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        self::connection()->executeStatement("UPDATE guests SET reply = 'maybe', replied_at = NOW(), ask_again = 'on', ask_again_on = '2026-12-07' WHERE id = :id", ['id' => $jide]);
        self::em()->clear();
        $this->as('PUT', '/api/events/' . $this->eventId . '/automatic-messages/reminders', ['on' => $main]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->setCredits(0);

        $this->warnAt('2026-12-05T11:00:00Z');

        $warned = Vec\filter($this->warnings(), static fn (array $warning): bool => Str\starts_with(Type\string()->coerce($warning['sendsAt']), '2026-12-07'));
        self::assertCount(1, $warned);
        self::assertSame($this->row('reminders')['whatsAppCredits'], Iter\first($warned)['credits'] ?? null, 'the send needs its WhatsApp message');
    }

    #[Test]
    public function aReplyOnlyReminderCarriesTheThreeAnswersAndATapRecordsAsTheRemindersButton(): void
    {
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved[self::NO_REPLY] = ['en' => WhatsAppCategory::Utility];
        $ada = $this->add('Ada Obi', null, self::ADA, agreed: true, unnamed: 1);
        $bisi = $this->add('Bisi Bello', null, self::BISI, agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        $this->sendAt(self::REPLY_DAYS[0]);

        $removed = $this->guest($bisi);
        $removed->remove(new DateTimeImmutable(self::REPLY_DAYS[0]), null);
        self::em()->flush();
        $this->tap('removed', self::BISI, $this->templateTo(self::BISI)->quickReplies[0]);
        $this->work();
        self::assertSame(GuestReply::NoReply, $this->guest($bisi)->getReply(), 'a removed guest\'s tap records nothing');
        self::assertSame([], $sender->sessionTexts, 'and sends nothing');

        $reminder = $this->templateTo(self::ADA);
        self::assertSame(self::NO_REPLY, $reminder->name);
        self::assertSame(['Funmi Adeyemi', "Amara and Tobi's wedding", 'December 19, 2026'], $reminder->body);
        self::assertSame($this->guest($ada)->getLinkToken(), $reminder->button, 'Coming opens her page at the reminder\'s path');
        self::assertCount(2, $reminder->quickReplies);
        self::assertMatchesRegularExpression('/^[a-f0-9]{32}$/D', $reminder->quickReplies[0]);
        self::assertNotSame($reminder->quickReplies[0], $reminder->quickReplies[1]);
        [$no, $maybe] = $reminder->quickReplies;

        $this->tap('unsigned', self::ADA, $no, signed: false);
        self::assertSame(401, $this->statusCode());
        $this->tap('wrong-number', self::BISI, $no);
        $this->tap('unknown', self::ADA, Str\repeat('a', 32));
        $this->work();
        self::assertSame(GuestReply::NoReply, $this->guest($ada)->getReply());
        self::assertSame([], $sender->sessionTexts);

        $this->tap('tap-one', self::ADA, $maybe);
        $this->tap('tap-one', self::ADA, $maybe);
        $this->work();
        self::assertSame(GuestReply::Maybe, $this->guest($ada)->getReply());
        self::assertSame(GuestReplySource::WhatsAppReminderButton, $this->guest($ada)->getReplySource());
        self::assertCount(1, $sender->sessionTexts, 'a redelivered tap adds no reply and no confirmation');
        self::assertStringContainsString('Your companions are on hold until you decide.', $this->texts()[0]);
        self::assertStringEndsWith('If you change your mind, you can change your answer on your own page.', $this->texts()[0]);

        $this->tap('tap-two', self::ADA, $no);
        $this->work();
        self::assertSame(GuestReply::NotComing, $this->guest($ada)->getReply());
        self::assertCount(2, $sender->sessionTexts, 'a changed answer has its own confirmation within 24 hours');

        $guests = $this->as('GET', '/api/events/' . $this->eventId . '/guests');
        $row = Iter\first(Vec\filter(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($guests['guests'] ?? []),
            static fn (array $one): bool => $ada === $one['id'],
        )) ?? self::fail('no row');
        self::assertSame('whatsAppReminderButton', $row['replySource']);

        self::connection()->executeStatement("UPDATE guests SET reply = 'coming' WHERE id = :id", ['id' => $ada]);
        $this->tap('tap-coming', self::ADA, $no);
        $this->work();
        self::assertSame(GuestReply::Coming, $this->guest($ada)->getReply(), 'a tap never replaces Coming');
        self::assertSame('Your answer is Coming, so nothing has changed. To change it, open your page with “Yes, I’ll be there” in this reminder.', $this->texts()[2]);
    }

    #[Test]
    public function theNotSureYetAskCarriesComingAndNotComingOnly(): void
    {
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved[self::NOT_SURE] = ['en' => WhatsAppCategory::Utility];
        $jide = $this->add('Jide Ojo', null, self::ADA, agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        self::connection()->executeStatement("UPDATE guests SET reply = 'maybe', replied_at = NOW(), ask_again = 'on', ask_again_on = '2026-12-05' WHERE id = :id", ['id' => $jide]);
        self::em()->clear();
        $this->as('PUT', '/api/events/' . $this->eventId . '/automatic-messages/reminders', ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->sendAt(self::REPLY_DAYS[0]);

        $reminder = $this->templateTo(self::ADA);
        self::assertSame(self::NOT_SURE, $reminder->name);
        self::assertSame(['Funmi Adeyemi', "Amara and Tobi's wedding", 'December 19, 2026'], $reminder->body);
        self::assertCount(1, $reminder->quickReplies, 'no I\'m not sure yet to repeat their answer');

        $this->tap('tap-no', self::ADA, $reminder->quickReplies[0]);
        $this->work();
        self::assertSame(GuestReply::NotComing, $this->guest($jide)->getReply());
        self::assertSame(GuestReplySource::WhatsAppReminderButton, $this->guest($jide)->getReplySource());
    }

    /** @return iterable<string, array{?WhatsAppCategory}> */
    public static function answersUnavailable(): iterable
    {
        yield 'approved as Marketing' => [WhatsAppCategory::Marketing];
        yield 'not approved, paused or disabled' => [null];
    }

    #[Test]
    #[DataProvider('answersUnavailable')]
    public function withItsAnswersUnavailableInTheGuestsLanguageItGoesPageOnly(?WhatsAppCategory $approved): void
    {
        self::service(RecordingWhatsAppSender::class)->approved[self::NO_REPLY] = [
            ...null === $approved ? [] : ['en' => $approved],
            'es' => WhatsAppCategory::Utility,
        ];
        $this->add('Ada Obi', null, self::ADA, agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        $this->sendAt(self::REPLY_DAYS[0]);

        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(1, $templates, 'one WhatsApp reminder for the send');
        self::assertSame(self::TEMPLATE, $templates[0]['message']->name);
        self::assertSame('your answer', $templates[0]['message']->body[3]);
        self::assertSame([], $templates[0]['message']->quickReplies);
    }

    #[Test]
    public function aReminderForNamesKeepsThePageOnlyTemplate(): void
    {
        self::service(RecordingWhatsAppSender::class)->approved[self::NO_REPLY] = ['en' => WhatsAppCategory::Utility];
        self::service(RecordingWhatsAppSender::class)->approved[self::NOT_SURE] = ['en' => WhatsAppCategory::Utility];
        $lola = $this->add('Lola Ade', null, self::ADA, agreed: true, unnamed: 1);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        self::connection()->executeStatement("UPDATE guests SET reply = 'coming', replied_at = NOW() WHERE id = :id OR host_id = :id", ['id' => $lola]);
        self::em()->clear();
        $this->sendAt(self::REPLY_DAYS[0]);

        $reminder = $this->templateTo(self::ADA);
        self::assertSame(self::TEMPLATE, $reminder->name);
        self::assertSame([], $reminder->quickReplies);
    }

    #[Test]
    public function aRemindersTapWithTooFewCreditsRecordsAndNeverDrawsOnTheInvitationSubsidy(): void
    {
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved[self::NO_REPLY] = ['en' => WhatsAppCategory::Utility];
        $sender->approved['soirely_invitation_answers'] = ['en' => WhatsAppCategory::Utility];
        $ada = $this->add('Ada Obi', null, self::ADA, agreed: true);
        $bisi = $this->add('Bisi Bello', null, self::BISI, agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        $invitation = $this->templateTo(self::BISI);
        self::assertSame('soirely_invitation_answers', $invitation->name);
        $this->sendAt(self::REPLY_DAYS[0]);
        $no = $this->templateTo(self::ADA)->quickReplies[0];
        self::putStandIn();
        $this->setCredits(0);

        $this->tap('tap-broke', self::ADA, $no);
        $this->work();

        self::assertSame(GuestReply::NotComing, $this->guest($ada)->getReply());
        self::assertSame([], $sender->sessionTexts, 'no confirmation is sent or held');
        self::assertContains('tap-broke', $sender->read, 'the tap is marked read');
        self::assertSame(0, Type\int()->coerce(self::connection()->fetchOne('SELECT COUNT(*) FROM whatsapp_subsidised_messages')));

        $this->tap('tap-invitation', self::BISI, $invitation->quickReplies[0]);
        $this->work();

        self::assertSame(GuestReply::NotComing, $this->guest($bisi)->getReply());
        self::assertCount(1, $sender->sessionTexts, 'the same tap on the invitation is confirmed on the subsidy');
        self::assertSame(1, Type\int()->coerce(self::connection()->fetchOne('SELECT COUNT(*) FROM whatsapp_subsidised_messages')));
    }

    /** @return iterable<string, array{string, int, ?GuestReply, bool}> */
    public static function quickReplyReceipts(): iterable
    {
        yield 'Sorry, I can\'t before a Not sure yet receipt is due' => [self::NO_REPLY, 0, GuestReply::Maybe, true];
        yield 'I\'m not sure yet before a Not coming receipt is due' => [self::NO_REPLY, 1, GuestReply::NotComing, true];
        yield 'Sorry, I can\'t repeated while its receipt is pending' => [self::NO_REPLY, 0, GuestReply::NotComing, false];
        yield 'I\'m not sure yet repeated while its receipt is pending' => [self::NO_REPLY, 1, GuestReply::Maybe, false];
        yield 'the follow-up\'s Sorry, I can\'t with nothing pending' => [self::NOT_SURE, 0, null, true];
        yield 'the follow-up\'s Sorry, I can\'t repeated while its receipt is pending' => [self::NOT_SURE, 0, GuestReply::NotComing, false];
    }

    #[Test]
    #[DataProvider('quickReplyReceipts')]
    public function aRemindersQuickReplyIsConfirmedInTheChatAloneAndCancelsOnlyTheReceiptItSupersedes(string $template, int $button, ?GuestReply $onThePage, bool $changes): void
    {
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved[$template] = ['en' => WhatsAppCategory::Utility];
        $ada = $this->add('Ada Obi', 'ada@ire.events', self::ADA, agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);

        if (self::NOT_SURE === $template) {
            self::connection()->executeStatement("UPDATE guests SET reply = 'maybe', replied_at = NOW(), ask_again = 'on', ask_again_on = '2026-12-05' WHERE id = :id", ['id' => $ada]);
            self::em()->clear();
            $this->as('PUT', '/api/events/' . $this->eventId . '/automatic-messages/reminders', ['on' => false]);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        $this->sendAt(self::REPLY_DAYS[0]);
        $reminder = $this->templateTo(self::ADA);
        self::assertSame($template, $reminder->name);
        self::service(RecordingEmailSender::class)->sent = [];

        if (null !== $onThePage) {
            self::mockTime(new DateTimeImmutable('2026-12-05T15:10:00Z'));
            $this->as('POST', '/api/guest-links/reply', ['token' => $reminder->button, 'answer' => $onThePage->value]);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        self::mockTime(new DateTimeImmutable('2026-12-05T15:12:00Z'));
        $this->tap('tap', self::ADA, $reminder->quickReplies[$button]);
        $this->work();
        self::assertSame(GuestReplySource::WhatsAppReminderButton === $this->guest($ada)->getReplySource(), $changes, 'a repeat leaves the page\'s answer and source');
        self::assertCount(1, $sender->sessionTexts, 'the tap is confirmed in the chat');

        self::mockTime(new DateTimeImmutable('2026-12-05T15:20:00Z'));
        $this->work();
        self::assertCount($changes ? 0 : 1, $this->guestEmails($ada), 'a superseded receipt never goes; a pending one goes when it was due');
        self::assertSame($changes ? [] : ['sent'], $this->replyReceiptStates($ada));

        self::mockTime(new DateTimeImmutable('2026-12-05T15:30:00Z'));
        $this->as('POST', '/api/guest-links/reply', ['token' => $reminder->button, 'answer' => GuestReply::Coming->value, 'whatsAppReminderLink' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(GuestReplySource::WhatsAppReminderLink, $this->guest($ada)->getReplySource());
        self::mockTime(new DateTimeImmutable('2026-12-05T15:40:00Z'));
        $this->work();
        self::assertCount($changes ? 1 : 2, $this->guestEmails($ada), 'Send my answer after the reminder\'s Yes link has the usual receipt');
        self::assertSame($changes ? ['sent'] : ['sent', 'sent'], $this->replyReceiptStates($ada));
    }

    /** @return iterable<string, array{string}> */
    public static function unconfirmedTaps(): iterable
    {
        yield 'too few credits' => ['credits'];
        yield 'WhatsApp stopped' => ['stopped'];
    }

    #[Test]
    #[DataProvider('unconfirmedTaps')]
    public function aRemindersQuickReplyWithNoChatConfirmationStillSendsNoEmailReceipt(string $case): void
    {
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved[self::NO_REPLY] = ['en' => WhatsAppCategory::Utility];
        $ada = $this->add('Ada Obi', 'ada@ire.events', self::ADA, agreed: true);
        $this->invite(['whatsapp'], ['remindersByWhatsApp' => true]);
        $this->sendAt(self::REPLY_DAYS[0]);
        $no = $this->templateTo(self::ADA)->quickReplies[0];
        self::service(RecordingEmailSender::class)->sent = [];

        if ('credits' === $case) {
            self::putStandIn();
            $this->setCredits(0);
        } else {
            self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::WhatsApp, self::ADA, GuestSuppressionReason::OptedOut);
        }

        $this->tap('tap-unconfirmed', self::ADA, $no);
        $this->work();
        self::assertSame(GuestReply::NotComing, $this->guest($ada)->getReply());
        self::assertSame([], $sender->sessionTexts);

        self::mockTime(new DateTimeImmutable('2026-12-05T15:30:00Z'));
        $this->work();
        self::assertSame([], $this->guestEmails($ada));
        self::assertSame([], $this->replyReceiptStates($ada));
    }

    /** @return list<mixed> */
    private function guestEmails(string $guest): array
    {
        return Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => $guest === $sent['recipient']->id->toRfc4122());
    }

    /** @return list<string> */
    private function replyReceiptStates(string $guest): array
    {
        $response = $this->as('GET', '/api/events/' . $this->eventId . '/guests/' . $guest);
        self::assertSame(200, $this->statusCode());
        $details = Type\shape(['replyReceipts' => Type\vec(Type\shape(['state' => Type\string()], true))], true)->coerce($response['guest'] ?? null);

        return Vec\map($details['replyReceipts'], static fn (array $receipt): string => $receipt['state']);
    }

    private function setCredits(int $credits): void
    {
        self::connection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    private function balance(): int
    {
        return Type\int()->coerce(self::connection()->fetchOne(
            'SELECT credit_balance FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    /** @return list<?string> the day's WhatsApp reminder: its status, its hold and why it was not sent */
    private function whatsApp(string $day): array
    {
        $row = self::connection()->fetchAssociative(
            "SELECT status, held, not_sent_reason FROM notification_deliveries WHERE type = :type AND channel = 'whatsapp' AND source_id = :source",
            ['type' => AnswerReminder::NAME, 'source' => $this->eventId . ':' . $day],
        ) ?: self::fail('no WhatsApp message for ' . $day);

        return Vec\map(Vec\values($row), static fn (mixed $value): ?string => Type\nullable(Type\string())->coerce($value));
    }

    private function menu(string $chooseBy): void
    {
        $course = $this->as('POST', '/api/events/' . $this->eventId . '/menu/courses', ['name' => 'Main', 'servedAt' => null]);
        $courseId = Type\string()->coerce($course['courseId'] ?? null);
        $this->as('POST', '/api/events/' . $this->eventId . '/menu/courses/' . $courseId . '/dishes', ['name' => 'Jollof rice', 'containsNone' => true, 'onlyForEvent' => true]);
        $this->as('PUT', '/api/events/' . $this->eventId . '/menu/courses/' . $courseId, ['name' => 'Main', 'answer' => 'choose', 'skippable' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::connection()->executeStatement('UPDATE menu_courses SET choose_by = :day WHERE id = :id', ['day' => $chooseBy, 'id' => $courseId]);
        self::em()->clear();
    }

    private function warnAt(string $at): void
    {
        self::mockTime(new DateTimeImmutable($at));
        $checker = self::service(CreditsWarningChecker::class);

        foreach ($checker->organisations() as $id) {
            $checker->check(Uuid::fromString($id));
        }

        self::em()->clear();
    }

    /** @return list<array<string, mixed>> */
    private function warnings(): array
    {
        $card = $this->as('GET', '/api/events/' . $this->eventId . '/automatic-messages');
        self::assertSame(200, $this->statusCode(), Json\encode($card));

        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($card['creditsWarnings'] ?? self::fail('no creditsWarnings'));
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

    private function add(string $name, ?string $email, ?string $mobile = null, bool $agreed = false, int $unnamed = 0): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email, 'companions' => Vec\fill(Type\uint()->coerce($unnamed), ['fullName' => null])]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE guests SET mobile = :mobile WHERE id = :id', ['mobile' => $mobile, 'id' => $id]);
        self::em()->clear();

        if ($agreed) {
            $this->agree($id);
        }

        return $id;
    }

    private function templateTo(string $number): WhatsAppTemplateMessage
    {
        return Iter\first(Vec\filter(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $out): bool => $number === $out['to']))['message'] ?? self::fail('nothing went to ' . $number);
    }

    /** @return list<string> */
    private function texts(): array
    {
        return Vec\map(self::service(RecordingWhatsAppSender::class)->sessionTexts, static fn (array $text): string => $text['text']);
    }

    private function guest(string $id): Guest
    {
        self::em()->clear();

        return self::em()->find(Guest::class, $id) ?? self::fail('no guest');
    }

    private function tap(string $id, string $from, string $payload, bool $signed = true): void
    {
        $body = Json\encode(['entry' => [['changes' => [['value' => ['messages' => [[
            'id' => $id, 'from' => Str\trim_left($from, '+'), 'type' => 'button', 'button' => ['payload' => $payload],
        ]]]]]]]]);

        $this->client->request('POST', '/api/webhooks/whatsapp', server: [
            'CONTENT_TYPE' => 'application/json',
            ...$signed ? ['HTTP_X_HUB_SIGNATURE_256' => 'sha256=' . \hash_hmac('sha256', $body, 'development-app-secret')] : [],
        ], content: $body);

        if ($signed) {
            self::assertSame(200, $this->statusCode(), (string) $this->client->getResponse()->getContent());
        }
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
