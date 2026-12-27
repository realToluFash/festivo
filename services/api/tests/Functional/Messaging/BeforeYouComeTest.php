<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Billing\Catalogue\Catalogue;
use App\Domain\Billing\Credits\HeldForCredits;
use App\Domain\Billing\Meter\UnitPricer;
use App\Domain\Guest\Reminder\AnswerReminder;
use App\Domain\Guest\Reminder\AnswerReminderDates;
use App\Domain\Guest\Reminder\BeforeYouCome;
use App\Domain\Messaging\Audience\GuestAudienceResolver;
use App\Domain\Messaging\Channel\EmailSender;
use App\Domain\Messaging\Credits\TextsEstimate;
use App\Domain\Messaging\EmailSuppressions;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\Mail\MemberEmailHtml;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\NotificationScheduler;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\AnswerDue;
use App\Enum\ErrorCode;
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\MailProviderReport;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationCategory;
use App\Enum\NotificationChannel;
use App\Enum\UsageLine;
use App\Enum\WhatsAppConsentHow;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use DateTimeZone;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Iter;
use Psl\Json;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Mailer\MailerInterface;
use Symfony\Component\Mime\Email;
use Symfony\Component\Mime\RawMessage;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** sc-4329: Before you come goes once to each Coming guest the day before at 10:00 the event's time, by email, and by text too while its second switch is on. */
final class BeforeYouComeTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    /** The day before Saturday 19 December 2026, at 10:00 in London. */
    private const string DUE = '2026-12-18T10:00:00Z';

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
        $this->eventId = $this->draft();
    }

    #[Test]
    public function aDraftPlansNothingAndItsSwitchCannotBePressed(): void
    {
        self::assertSame([], $this->pending());
        $row = $this->row();
        self::assertSame([false, false, false], [$row['on'], $row['available'], $row['texts']]);

        $this->as('PUT', $this->switchPath(), ['on' => false]);
        self::assertSame([409, ErrorCode::EventStateInvalid->type()], [$this->statusCode(), $this->last()['type'] ?? null]);
    }

    #[Test]
    public function publishingPlansItTheDayBeforeAt10TheEventsTimeAndPlanningTwiceKeepsOne(): void
    {
        $this->publish();
        $this->patch(['startsAt' => '2026-12-19T16:00', 'endsAt' => '2026-12-20T02:00']);

        self::assertSame(['2026-12-18 10:00:00'], $this->pending());
        $row = $this->row();
        self::assertSame([true, true, false, '10:00'], [$row['on'], $row['available'], $row['texts'], $row['time']]);
        self::assertSame(['date' => '2026-12-18', 'count' => 0], $row['next']);
        self::assertNull($row['sent']);
    }

    #[Test]
    public function movingTheDateMovesItAcrossAChangeOfClocks(): void
    {
        $this->publish();
        $this->patch(['startsAt' => '2027-04-03T16:00', 'endsAt' => '2027-04-04T02:00']);

        self::assertSame(['2027-04-02 09:00:00'], $this->pending(), 'British Summer Time by then, so 10:00 in London is 09:00 UTC');
    }

    #[Test]
    public function itGoesOnlyToComingGuestsAndAGuestWithNoEmailIsNotReachedWhileItsTextsAreOff(): void
    {
        $this->publish();
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001', GuestReply::Coming);
        $this->add('Bisi Bello', 'bisi@example.test', null, GuestReply::NotComing);
        $this->add('Chidi Eze', 'chidi@example.test');
        $dayo = $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        $this->add('Efe Ola', null, null, GuestReply::Coming);

        self::assertSame(['date' => '2026-12-18', 'count' => 1], $this->row()['next'], 'Dayo cannot be reached by email, so is not counted');

        $this->sendAt(self::DUE);

        self::assertSame(['ada@example.test'], $this->emailed());
        self::assertSame([], $this->texted());
        $email = $this->emailTo('ada@example.test');
        self::assertSame("Amara and Tobi's wedding on Saturday 19 Dec: before you come", $email->subject);
        self::assertStringContainsString('Dear Ada Obi,', $email->body);
        self::assertStringContainsString('Saturday 19 Dec at 16:00', $email->body);
        self::assertStringContainsString("Where\nThe Grand Ballroom", $email->body);
        self::assertStringContainsString('Show my check-in code: https://app.soirely.test/i/' . $this->token($ada), $email->body);
        self::assertStringContainsString('My page: https://app.soirely.test/i/' . $this->token($ada), $email->body);
        self::assertStringNotContainsString('Your table', $email->body, 'the tables are not shared');
        self::assertSame([['email', 'failed', 'no_address']], $this->deliveriesOf($dayo));

        $send = $this->send();
        self::assertSame([0, ['email'], 1, [$dayo]], [$send['reached'], $send['channels'], $send['noEmail'], $send['noEmailGuests']], 'Dayo is counted among those with no email address, and Efe, with no mobile number either, is not (sc-159881)');
        self::assertSame(['date' => '2026-12-18', 'count' => 1], $this->row()['sent']);
        self::assertNull($this->row()['next']);
        self::assertTrue($this->row()['on']);
    }

    #[Test]
    public function beforeYouComeRecordsAStoppedEmailWithoutHandingItOver(): void
    {
        $this->publish();
        $ada = $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        $this->add('Bisi Bello', 'bisi@example.test', null, GuestReply::Coming);
        self::service(EmailSuppressions::class)->suppress('ada@example.test', MailProviderReport::Bounced);

        $this->sendAt(self::DUE);

        self::assertSame(['bisi@example.test'], $this->emailed());
        self::assertSame([['email', 'failed', 'bouncing']], $this->deliveriesOf($ada));
    }

    #[Test]
    public function theHostCanMarkAndUnmarkOnlySomeoneInTheBeforeYouComeAudience(): void
    {
        $this->publish();
        $dayo = $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        $other = $this->add('Efe Ola', null, null, GuestReply::NotComing);
        $this->sendAt(self::DUE);
        $path = '/api/events/' . $this->eventId . '/messages/before-you-come/told/';

        $this->as('PUT', $path . $other);
        self::assertSame(404, $this->statusCode());
        $this->as('PUT', $path . $dayo);
        self::assertSame(204, $this->statusCode());
        $this->as('PUT', $path . $dayo);
        self::assertSame(204, $this->statusCode());
        $marked = $this->send();
        self::assertSame([1, 0], [$marked['reached'], $marked['noEmail']]);
        self::assertArrayHasKey($dayo, $marked['told']);

        $this->as('DELETE', $path . $dayo);
        self::assertSame(204, $this->statusCode());
        $restored = $this->send();
        self::assertSame([0, [$dayo], []], [$restored['reached'], $restored['noEmailGuests'], $restored['told']]);
    }

    #[Test]
    public function theResendCheckCountsOnlyGuestsItsChannelsCanTellAndSendsTheBeforeYouComeText(): void
    {
        $this->publish();
        $this->setCredits(100);
        $guests = [
            $this->add('Ada Obi', null, '+447700900001', GuestReply::Coming),
            $this->add('Chidi Eze', null, '+447700900002', GuestReply::Coming),
            $this->add('Dayo Ade', null, '+447700900003', GuestReply::Coming),
        ];
        $this->sendAt(self::DUE);
        $path = '/api/events/' . $this->eventId . '/messages/before-you-come/resend';
        $email = $this->as('POST', $path . '/check', ['channels' => ['email']]);
        self::assertSame(200, $this->statusCode(), Json\encode($email));
        self::assertSame([3, 0], [$email['of'], $email['people']]);
        self::assertCount(3, $email['cantBeTold']);
        self::assertSame($guests, $this->send()['textable']);
        $check = $this->as('POST', $path . '/check', ['channels' => ['email', 'sms']]);
        self::assertSame(3, $check['people']);
        $sent = $this->as('POST', $path, ['channels' => ['email', 'sms'], 'rates' => $check['rates']]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::assertSame([], $this->send()['noEmailGuests']);
        $this->sendAt(self::DUE);
        self::assertCount(3, $this->texted());
        self::assertStringContainsString('Your details and check-in code:', $this->textTo('+447700900001'));
        $this->as('POST', $path, ['channels' => ['sms']]);
        self::assertSame(409, $this->statusCode());
    }

    #[Test]
    public function aGuestWhoDeclinedRemainsOnTheReceiptButDoesNotBlockResending(): void
    {
        $this->resendAfterGuestLeavesAudience(false);
    }

    #[Test]
    public function aRemovedGuestLeavesTheReceiptAndDoesNotBlockResending(): void
    {
        $this->resendAfterGuestLeavesAudience(true);
    }

    private function resendAfterGuestLeavesAudience(bool $removed): void
    {
        $this->publish();
        $this->setCredits(100);
        $ada = $this->add('Ada Obi', null, '+447700900001', GuestReply::Coming);
        $bisi = $this->add('Bisi Bello', null, '+447700900002', GuestReply::Coming);
        $dayo = $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        $this->sendAt(self::DUE);

        if ($removed) {
            $this->as('DELETE', '/api/events/' . $this->eventId . '/guests/' . $bisi);
            self::assertSame(204, $this->statusCode());
        } else {
            $this->answer($bisi, GuestReply::NotComing);
        }

        $send = $this->send();
        self::assertSame($removed ? [$ada, $dayo] : [$ada, $bisi, $dayo], $send['noEmailGuests']);
        self::assertSame([$ada, $dayo], $send['recoveryGuests']);
        self::assertSame([$ada, $dayo], $send['textable']);

        $path = '/api/events/' . $this->eventId . '/messages/before-you-come';
        $this->as('POST', $path . '/try-sms/' . $bisi . '/check', []);
        self::assertSame(409, $this->statusCode());
        $this->as('POST', $path . '/resend/check', ['guestId' => $bisi, 'channels' => ['email']]);
        self::assertSame(409, $this->statusCode());

        $check = $this->as('POST', $path . '/resend/check', ['channels' => ['sms']]);
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame([2, 2], [$check['of'], $check['people']]);
        $sent = $this->as('POST', $path . '/resend', ['channels' => ['sms'], 'rates' => $check['rates']]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->sendAt(self::DUE);
        self::assertSame(['+447700900001', '+447700900004'], $this->texted());
        $this->as('POST', $path . '/resend', ['channels' => ['sms']]);
        self::assertSame(409, $this->statusCode());
    }

    #[Test]
    public function theStartRefusesEveryRecoveryEvenWhenTheHostAlreadyOpenedTheCheck(): void
    {
        $this->publish();
        $dayo = $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        $this->sendAt(self::DUE);
        $path = '/api/events/' . $this->eventId . '/messages/before-you-come';
        $check = $this->as('POST', $path . '/try-sms/' . $dayo . '/check', []);
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        $this->mockTime(new DateTimeImmutable('2026-12-19T16:00:00Z'));
        foreach ([$path . '/resend', $path . '/resend/check'] as $url) {
            $this->as('POST', $url, ['channels' => ['email'], 'guestId' => $dayo]);
            self::assertSame(409, $this->statusCode());
            $this->as('POST', $url, ['channels' => ['sms']]);
            self::assertSame(409, $this->statusCode());
        }
        $this->as('POST', $path . '/try-sms/' . $dayo, ['rates' => $check['rates']]);
        self::assertSame(409, $this->statusCode());
        self::assertSame([], $this->send()['textable']);
        self::assertSame([['email', 'failed', 'no_address']], $this->deliveriesOf($dayo));
    }

    #[Test]
    public function switchingOffAfterTheSendRefusesRecoveryAndSwitchingOnOffersItAgain(): void
    {
        $this->publish();
        $dayo = $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        $this->sendAt(self::DUE);
        $path = '/api/events/' . $this->eventId . '/messages/before-you-come';
        $sms = $path . '/try-sms/' . $dayo;
        $bulk = $this->as('POST', $path . '/resend/check', ['channels' => ['sms']]);
        self::assertSame(200, $this->statusCode(), Json\encode($bulk));
        $check = $this->as('POST', $sms . '/check', []);
        self::assertSame(200, $this->statusCode(), Json\encode($check));

        $this->as('PUT', $this->switchPath(), ['on' => false]);
        self::assertSame(200, $this->statusCode());
        $send = $this->send();
        self::assertSame([], $send['recoveryGuests']);
        self::assertSame([], $send['textable']);
        self::assertSame([$dayo], $send['noEmailGuests']);
        foreach ([$path . '/resend', $path . '/resend/check'] as $url) {
            $this->as('POST', $url, ['channels' => ['email'], 'guestId' => $dayo]);
            self::assertSame(409, $this->statusCode());
            $this->as('POST', $url, ['channels' => ['sms'], 'rates' => $bulk['rates']]);
            self::assertSame(409, $this->statusCode());
        }
        $this->as('POST', $sms . '/check', []);
        self::assertSame(409, $this->statusCode());
        $this->as('POST', $sms, ['rates' => $check['rates']]);
        self::assertSame(409, $this->statusCode());
        self::assertSame([['email', 'failed', 'no_address']], $this->deliveriesOf($dayo));
        self::assertSame(0, self::connection()->fetchOne("SELECT COUNT(*) FROM usage_records WHERE kind = 'sms'"));

        $this->as('PUT', $this->switchPath(), ['on' => true]);
        self::assertSame(200, $this->statusCode());
        $send = $this->send();
        self::assertSame([$dayo], $send['recoveryGuests']);
        self::assertSame([$dayo], $send['textable']);
    }

    #[Test]
    #[DataProvider('waitingRecoveryTexts')]
    public function aWaitingRecoveryTextCountsWhenSwitchingOffAndIsCancelledWithoutCharge(int $credits, string $waiting): void
    {
        $this->publish();
        $dayo = $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        $this->setCredits($credits);
        $this->sendAt(self::DUE);
        $this->mockTime(new DateTimeImmutable('2026-12-19T04:00:00Z'));
        $path = '/api/events/' . $this->eventId . '/messages/before-you-come/try-sms/' . $dayo;
        $check = $this->as('POST', $path . '/check', []);
        self::assertSame(1, $check[$waiting]);
        $this->as('POST', $path, ['rates' => $check['rates']]);
        self::assertSame(202, $this->statusCode());
        self::assertSame(1, $this->row()['waiting']);

        $this->as('PUT', $this->switchPath(), ['on' => false]);
        self::assertSame(200, $this->statusCode());
        self::assertSame([['email', 'failed', 'no_address']], $this->deliveriesOf($dayo));
        self::assertSame(0, $this->row()['waiting']);
        $this->as('PUT', $this->switchPath(), ['on' => true]);
        self::assertSame(200, $this->statusCode());
        $this->sendAt('2026-12-19T10:00:00Z');
        self::assertSame([], $this->texted());
        self::assertSame([$dayo], $this->send()['textable']);
        self::assertSame(0, self::connection()->fetchOne("SELECT COUNT(*) FROM usage_records WHERE kind = 'sms'"));
    }

    /** @return iterable<string, array{int, string}> */
    public static function waitingRecoveryTexts(): iterable
    {
        yield 'quiet hours' => [100, 'textsWaiting'];
        yield 'held for credits' => [0, 'textsHeld'];
    }

    #[Test]
    public function aRecoveryTextWaitingForMorningExpiresAtTheStartWithoutCharge(): void
    {
        $this->publish();
        $this->patch(['startsAt' => '2026-12-19T08:00', 'endsAt' => '2026-12-19T18:00']);
        $dayo = $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        $this->setCredits(100);
        $this->sendAt(self::DUE);
        $this->mockTime(new DateTimeImmutable('2026-12-19T04:00:00Z'));
        $path = '/api/events/' . $this->eventId . '/messages/before-you-come/try-sms/' . $dayo;
        $check = $this->as('POST', $path . '/check', []);
        self::assertSame(1, $check['textsWaiting']);
        $this->as('POST', $path, ['rates' => $check['rates']]);
        self::assertSame(202, $this->statusCode());
        $this->sendAt('2026-12-19T08:00:00Z');
        self::assertSame([], $this->texted());
        self::assertSame(['sms', 'too_late', null], $this->deliveriesOf($dayo)[1]);
        self::assertSame(0, self::connection()->fetchOne("SELECT COUNT(*) FROM usage_records WHERE kind = 'sms'"));
    }

    #[Test]
    public function withItsTextsOnACuriousApostropheGoesPlainAndTheEmailKeepsIt(): void
    {
        $this->publish();
        $this->patch(['name' => 'Amara and Tobi’s wedding']);
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001', GuestReply::Coming);
        $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);

        self::assertSame(2, Type\shape(['count' => Type\int()], true)->coerce($this->row()['next'])['count']);

        $this->sendAt(self::DUE);

        self::assertSame(['+447700900001', '+447700900004'], $this->texted());
        self::assertStringStartsWith(
            "Funmi Adeyemi: Amara and Tobi's wedding is on 19 December 2026, 16:00 at The Grand Ballroom. Your details and check-in code: https://app.soirely.test/i/" . $this->token($ada),
            $this->textTo('+447700900001'),
        );
        self::assertFalse(SmsSegmentCounter::count($this->textTo('+447700900001'))->unicode, 'Intl\'s time carries no narrow space into the text');
        self::assertStringContainsString('Amara and Tobi’s wedding', $this->emailTo('ada@example.test')->subject);
    }

    #[Test]
    public function textsUseTheEventsLocalDateAndTheEstimateMatchesTheDeliveredSms(): void
    {
        $this->eventId = $this->draft('Africa/Lagos');
        $this->patch(['startsAt' => '2026-12-05T00:30', 'endsAt' => '2026-12-05T08:00', 'name' => 'Amara and Tobi’s wedding']);
        $hosts = 'Chief Olusegun Adebayo-Williams and Dr. Funmilayo Adebayo-Williams';
        $venue = 'The Lancaster Ballroom, The Savoy';
        self::connection()->executeStatement('UPDATE events SET hosts = :hosts, venue_name = :venue WHERE id = :id', ['hosts' => Json\encode(['Chief Olusegun Adebayo-Williams', 'Dr. Funmilayo Adebayo-Williams']), 'venue' => $venue, 'id' => $this->eventId]);
        self::em()->clear();
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001', GuestReply::Coming);
        $dayo = $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        self::service(WhatsAppConsents::class)->byHost(self::em()->find(Guest::class, $ada) ?? self::fail('no guest'), self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), WhatsAppConsentHow::InPerson);
        self::em()->clear();

        $credits = $this->row()['textsCredits'];
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        self::assertSame('2026-12-04 23:30', $event->getStartsAt()->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i'));
        $guest = self::em()->find(Guest::class, $dayo) ?? self::fail('no guest');
        $beforeYouCome = self::service(BeforeYouCome::class);
        $preview = $beforeYouCome->smsPreview($event, $guest, 'en') ?? self::fail('no SMS preview');
        $whatsApp = $beforeYouCome->render(
            NotificationChannel::WhatsApp,
            new Recipient(NotificationAudienceKind::Guest, Uuid::fromString($ada), '', 'en', '+447700900001'),
            [['eventId' => $this->eventId, 'kind' => BeforeYouCome::DAY, 'day' => '2026-12-04']],
        );

        $this->sendAt('2026-12-04T09:00:00Z');

        $sent = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(1, $sent, Json\encode($this->deliveriesOf($ada)));
        self::assertSame('+447700900001', $sent[0]['to']);
        self::assertSame(
            ['soirely_before_you_come', 'en', [$hosts, 'Amara and Tobi’s wedding', '5 December 2026', '00:30', $venue], $this->token($ada)],
            [$sent[0]['message']->name, $sent[0]['message']->language, $sent[0]['message']->body, $sent[0]['message']->button],
        );
        self::assertSame("{$hosts}: Amara and Tobi’s wedding is on 5 December 2026, 00:30 at {$venue}. Tap My page for your details and check-in code.", $whatsApp->body);
        self::assertSame(['+447700900004'], $this->texted());
        $sms = $this->textTo('+447700900004');
        self::assertStringContainsString("Amara and Tobi's wedding is on 5 December 2026, 00:30 at {$venue}.", $sms);
        self::assertSame($sms, $preview->text);
        self::assertSame(2, $preview->count->parts);
        self::assertFalse($preview->count->unicode);
        self::assertSame(self::service(TextsEstimate::class)->credits([
            ['number' => '+447700900004', 'text' => $sms],
            ['number' => '+447700900001', 'text' => null],
        ]), $credits);
        self::assertSame(['ada@example.test'], $this->emailed());
        self::assertSame([['email', 'sent', null], ['whatsapp', 'sent', null]], $this->deliveriesOf($ada));
    }

    #[Test]
    #[DataProvider('nonEnglishSmsDates')]
    public function smsPreviewsKeepTheDateFormatOfTheGuestsLanguage(string $locale, string $date): void
    {
        $this->patch(['startsAt' => '2026-12-05T16:00', 'endsAt' => '2026-12-05T20:00']);
        $guestId = $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $guest = self::em()->find(Guest::class, $guestId) ?? self::fail('no guest');

        $preview = self::service(BeforeYouCome::class)->smsPreview($event, $guest, $locale) ?? self::fail('no SMS preview');

        self::assertStringContainsString($date, $preview->text);
    }

    /** @return iterable<string, array{string, string}> */
    public static function nonEnglishSmsDates(): iterable
    {
        yield 'Spanish' => ['es', '5 de diciembre de 2026'];
        yield 'French' => ['fr', '5 décembre 2026'];
        yield 'Portuguese' => ['pt', '5 de dezembro de 2026'];
    }

    #[Test]
    public function aGuestWhoSaysComingAfterItWentGetsItOnceAndOneWhoStoppedComingGetsNothing(): void
    {
        $this->publish();
        $ada = $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        $bisi = $this->add('Bisi Bello', 'bisi@example.test', null, GuestReply::Coming);
        $chidi = $this->add('Chidi Eze', 'chidi@example.test');
        $this->answer($bisi, GuestReply::NotComing);

        $this->sendAt(self::DUE);
        self::assertSame(['ada@example.test'], $this->emailed());

        $this->sendAt('2026-12-18T15:00:00Z', fn () => $this->answer($chidi, GuestReply::Coming));
        self::assertSame(['chidi@example.test'], $this->emailed());

        $this->answer($ada, GuestReply::NotComing);
        $this->sendAt('2026-12-18T16:00:00Z', fn () => $this->answer($ada, GuestReply::Coming));
        self::assertSame([], $this->emailed(), 'Ada already had it');
        self::assertSame(2, $this->row()['sent']['count'] ?? null);
    }

    #[Test]
    public function switchingItOffCancelsWhatWaitsAndNothingGoes(): void
    {
        $this->publish();
        $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        self::assertSame(1, $this->row()['waiting']);

        $this->as('PUT', $this->switchPath(), ['on' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([], $this->pending());

        $this->sendAt(self::DUE);
        self::assertSame([], $this->emailed());
    }

    #[Test]
    public function switchingItsTextsOnAfterTheSendTextsOnlyTheGuestsWithNoEmail(): void
    {
        $this->publish();
        $this->add('Ada Obi', 'ada@example.test', '+447700900001', GuestReply::Coming);
        $dayo = $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        $this->sendAt(self::DUE);
        self::assertSame([1, [$dayo]], [$this->send()['noEmail'], $this->send()['noEmailGuests']]);

        $this->sendAt('2026-12-18T12:00:00Z', function (): void {
            $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        });

        self::assertSame([], $this->emailed());
        self::assertSame(['+447700900004'], $this->texted());
        self::assertSame(2, $this->row()['sent']['count'] ?? null);
        self::assertSame([0, []], [$this->send()['noEmail'], $this->send()['noEmailGuests']], 'the text reached Dayo, so the group empties (sc-159881)');
    }

    #[Test]
    public function aGuestWhoSaysComingAsItsTextsAreSwitchedOnStillGetsItOnce(): void
    {
        $this->publish();
        $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        $yaw = $this->add('Yaw Boateng', 'yaw@example.test', '+447700900002');
        $kofi = $this->add('Kofi Asante', null, '+447700900003');
        $this->sendAt(self::DUE);

        $this->sendAt('2026-12-18T10:13:00Z', function () use ($yaw, $kofi): void {
            $this->answer($yaw, GuestReply::Coming);
            $this->answer($kofi, GuestReply::Coming);
            $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        });

        self::assertSame(['yaw@example.test'], $this->emailed());
        self::assertSame(['+447700900003'], Vec\filter($this->texted(), static fn (string $number): bool => '+447700900003' === $number), 'Kofi gets one text, not one from each send');
        self::assertCount(1, Vec\filter($this->deliveriesOf($kofi), static fn (array $delivery): bool => 'sent' === $delivery[1]));
    }

    #[Test]
    public function atNoCreditsTheEmailGoesAndTheTextIsDroppedUnchargedAtTheStart(): void
    {
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001', GuestReply::Coming);
        $this->setCredits(0);

        $this->sendAt(self::DUE);
        self::assertSame(['ada@example.test'], $this->emailed());
        self::assertSame([], $this->texted());
        self::assertSame([['email', 'sent', null], ['sms', 'pending', null]], $this->deliveriesOf($ada));

        $this->sendAt('2026-12-19T16:00:00Z');
        self::assertSame([], $this->texted());
        self::assertSame(['sms', 'too_late', 'waited_for_credits'], $this->deliveriesOf($ada)[1] ?? null, 'held for credits to the minute it starts, it is too late, not no longer due');
        self::assertSame(0, self::connection()->fetchOne("SELECT COUNT(*) FROM usage_records WHERE kind = 'sms'"));
        self::assertSame([['email', 'sent', null], ['sms', 'not_sent', 'credits']], $this->shownTo($ada), 'the host is told the credits ran out');
    }

    #[Test]
    public function aTextHeldForCreditsIsTooLateAtAStartMovedEarlierAfterItWasQueued(): void
    {
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001', GuestReply::Coming);
        $this->setCredits(0);
        $this->sendAt(self::DUE);

        $this->patch(['startsAt' => '2026-12-18T12:00', 'endsAt' => '2026-12-18T22:00']);
        $this->sendAt('2026-12-18T12:00:00Z');

        self::assertSame([], $this->texted());
        self::assertSame(['sms', 'too_late', 'waited_for_credits'], $this->deliveriesOf($ada)[1] ?? null);
        self::assertSame([['email', 'sent', null], ['sms', 'not_sent', 'credits']], $this->shownTo($ada));
    }

    #[Test]
    public function aTextHeldForCreditsInLagosIsTooLateAtItsStartWithNoDateMoved(): void
    {
        $this->eventId = $this->draft('Africa/Lagos');
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        $ada = $this->add('Ada Obi', 'ada@example.test', '+2348030000001', GuestReply::Coming);
        $this->setCredits(0);
        $this->sendAt('2026-12-18T09:00:00Z');

        $this->sendAt('2026-12-19T15:00:00Z');

        self::assertSame(['sms', 'too_late', 'waited_for_credits'], $this->deliveriesOf($ada)[1] ?? null, '16:00 in Lagos is 15:00 UTC');
        self::assertSame([['email', 'sent', null], ['sms', 'not_sent', 'credits']], $this->shownTo($ada));
    }

    #[Test]
    public function aGuestInNewYorkWhoSaysComingHoursBeforeTheStartIsStillEmailed(): void
    {
        $this->eventId = $this->draft('America/New_York');
        $this->publish();
        $ada = $this->add('Ada Obi', 'ada@example.test');
        $this->sendAt('2026-12-18T15:00:00Z');

        $this->sendAt('2026-12-19T18:00:00Z', fn () => $this->answer($ada, GuestReply::Coming));

        self::assertSame(['ada@example.test'], $this->emailed(), '13:00 in New York, three hours before its 16:00 start');
    }

    #[Test]
    public function aTextHeldForCreditsGoesOnATopUpPastAStartMovedLater(): void
    {
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001', GuestReply::Coming);
        $this->setCredits(0);
        $this->sendAt(self::DUE);

        $this->patch(['startsAt' => '2026-12-20T16:00', 'endsAt' => '2026-12-21T02:00']);
        $this->sendAt('2026-12-19T17:00:00Z', fn () => $this->setCredits(100000));

        self::assertSame(['+447700900001'], $this->texted());
        self::assertSame(['sms', 'sent', null], $this->deliveriesOf($ada)[1] ?? null);
    }

    #[Test]
    public function creditsBackAtTheStartMinuteStillDropTheText(): void
    {
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001', GuestReply::Coming);
        $this->setCredits(0);
        $this->sendAt(self::DUE);

        $this->setCredits(100000);
        $this->sendAt('2026-12-19T16:00:00Z');

        self::assertSame([], $this->texted());
        self::assertSame(['sms', 'too_late', 'waited_for_credits'], $this->deliveriesOf($ada)[1] ?? null);
        self::assertSame(0, self::connection()->fetchOne("SELECT COUNT(*) FROM usage_records WHERE kind = 'sms'"));
    }

    #[Test]
    public function aGuestWhoSaysComingAtTheStartMinuteIsSentNothing(): void
    {
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        $this->sendAt(self::DUE);

        $this->sendAt('2026-12-19T16:00:00Z', function () use ($ada): void {
            $this->answer($ada, GuestReply::Coming);
        });

        self::assertSame([[], []], [$this->emailed(), $this->texted()]);
        self::assertSame([], Vec\filter($this->deliveriesOf($ada), static fn (array $delivery): bool => 'sent' === $delivery[1]));
    }

    #[Test]
    public function aTextWaitingForTheMorningPastTheStartSaysNothingOfCredits(): void
    {
        $this->publish();
        $this->patch(['startsAt' => '2026-12-19T08:00', 'endsAt' => '2026-12-19T14:00']);
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');

        $this->sendAt('2026-12-18T20:30:00Z', function () use ($ada): void {
            $this->answer($ada, GuestReply::Coming);
        });
        self::assertSame([['ada@example.test'], []], [$this->emailed(), $this->texted()]);

        $this->sendAt('2026-12-19T09:00:00Z');

        self::assertSame([], $this->texted());
        self::assertSame(['sms', 'too_late', null], $this->deliveriesOf($ada)[1] ?? null);
        self::assertSame([['email', 'sent', null], ['sms', 'not_sent', null]], $this->shownTo($ada));
    }

    #[Test]
    public function itsTextsSwitchedOnFromTheRowAfterGoLiveGoWithTheDaysSend(): void
    {
        $this->publish();
        $this->add('Ada Obi', 'ada@example.test', '+447700900001', GuestReply::Coming);
        $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        self::assertSame([false, 1], [$this->row()['texts'], Type\shape(['count' => Type\int()], true)->coerce($this->row()['next'])['count']]);

        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([true, 2], [$this->row()['texts'], Type\shape(['count' => Type\int()], true)->coerce($this->row()['next'])['count']]);

        $this->sendAt(self::DUE);

        self::assertSame(['ada@example.test'], $this->emailed());
        self::assertSame(['+447700900001', '+447700900004'], $this->texted());
        self::assertSame(0, $this->send()['noEmail']);
    }

    #[Test]
    public function aPausedEventsSendWaitsAndGoesOnResumeBeforeTheStart(): void
    {
        $this->publish();
        $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        $this->as('POST', '/api/events/' . $this->eventId . '/pause');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->sendAt(self::DUE);
        self::assertSame([], $this->emailed());

        $this->sendAt('2026-12-18T12:00:00Z', function (): void {
            $this->as('POST', '/api/events/' . $this->eventId . '/resume');
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        });
        self::assertSame(['ada@example.test'], $this->emailed());
    }

    #[Test]
    public function aSharedTableIsInTheEmail(): void
    {
        $this->publish();
        $ada = $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        $plan = '/api/events/' . $this->eventId . '/seating-plan';
        $this->as('POST', $plan, ['roomName' => 'Main hall', 'widthCm' => 2400, 'lengthCm' => 1800]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $table = Type\string()->coerce($this->as('POST', $plan . '/tables', ['shape' => 'round'])['tableId'] ?? self::fail(Json\encode($this->last())));
        $this->as('POST', $plan . '/guests/seat', ['guestId' => $ada, 'kind' => 'table', 'placeId' => $table, 'seat' => null, 'justGuest' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as('PATCH', $plan . '/sharing', ['shared' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->sendAt(self::DUE);

        self::assertStringContainsString("Your table\nTable 1", $this->emailTo('ada@example.test')->body);
    }

    #[Test]
    public function aHouseholdComingWithoutItsNamedGuestIsStillSentItWithOnlyThoseComingAndNoSeatOfTheirs(): void
    {
        $this->publish();
        $ada = $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        $guest = self::em()->find(Guest::class, $ada) ?? self::fail('no guest');
        self::em()->persist(Guest::companionOf($guest, 'Obi Okonkwo', 'obi okonkwo', 1, null));
        $guest->inviteAsHousehold(true);
        self::em()->flush();
        self::em()->clear();
        $plan = '/api/events/' . $this->eventId . '/seating-plan';
        $this->as('POST', $plan, ['roomName' => 'Main hall', 'widthCm' => 2400, 'lengthCm' => 1800]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $table = Type\string()->coerce($this->as('POST', $plan . '/tables', ['shape' => 'round'])['tableId'] ?? self::fail(Json\encode($this->last())));
        $this->as('POST', $plan . '/guests/seat', ['guestId' => $ada, 'kind' => 'table', 'placeId' => $table, 'seat' => null, 'justGuest' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as('PATCH', $plan . '/sharing', ['shared' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $guest = self::em()->find(Guest::class, $ada) ?? self::fail('no guest');
        $guest->markComingByGuest(false);
        self::em()->flush();
        self::em()->clear();
        $this->sendAt(self::DUE);

        self::assertSame(['ada@example.test'], $this->emailed());
        $email = $this->emailTo('ada@example.test');
        $body = $email->body;
        self::assertStringContainsString("Who’s coming\nObi Okonkwo\n", $body, 'its reader is not coming, so the list is not who comes with them');
        self::assertStringContainsString('Who’s coming', $email->html ?? '');
        self::assertStringNotContainsString('Coming with you', $email->html ?? '');
        self::assertStringNotContainsString('Your table', $body, 'the named guest\'s seat was freed with their Not coming');
    }

    /** @return iterable<string, array{string, string}> */
    public static function whoIsComingWords(): iterable
    {
        yield 'es' => ['es', 'Quién asistirá'];
        yield 'fr' => ['fr', 'Qui vient'];
        yield 'pt' => ['pt', 'Quem vai comparecer'];
    }

    #[Test]
    #[DataProvider('whoIsComingWords')]
    public function aHouseholdComingWithoutItsNamedGuestIsToldWhoIsComingInTheirLanguage(string $locale, string $heading): void
    {
        $this->publish();
        $ada = $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        $guest = self::em()->find(Guest::class, $ada) ?? self::fail('no guest');
        self::em()->persist(Guest::companionOf($guest, 'Obi Okonkwo', 'obi okonkwo', 1, null));
        $guest->inviteAsHousehold(true);
        $guest->markComingByGuest(false);
        $guest->setLanguage($locale);
        self::em()->flush();
        self::em()->clear();

        $this->sendAt(self::DUE);

        $email = $this->emailTo('ada@example.test');
        self::assertStringContainsString($heading . "\nObi Okonkwo\n", $email->body);
        self::assertStringContainsString($heading, $email->html ?? '');
    }

    #[Test]
    public function aHouseholdComingWithoutItsNamedGuestIsToldWhereEachSeatedCompanionSitsNamedOnesFirst(): void
    {
        $this->publish();
        $ada = $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        $guest = self::em()->find(Guest::class, $ada) ?? self::fail('no guest');
        $unnamed = Guest::companionOf($guest, null, null, 1, null);
        $esi = Guest::companionOf($guest, 'Esi Mensah', 'esi mensah', 2, null);
        $kofi = Guest::companionOf($guest, 'Kofi Mensah', 'kofi mensah', 3, null);
        self::em()->persist($unnamed);
        self::em()->persist($esi);
        self::em()->persist($kofi);
        $guest->inviteAsHousehold(true);
        self::em()->flush();
        $seated = [$ada => 0, $unnamed->getId()->toRfc4122() => 1, $esi->getId()->toRfc4122() => 0];
        self::em()->clear();
        $plan = '/api/events/' . $this->eventId . '/seating-plan';
        $this->as('POST', $plan, ['roomName' => 'Main hall', 'widthCm' => 2400, 'lengthCm' => 1800]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $tables = [];

        foreach ([0, 1] as $ignored) {
            $tables[] = Type\string()->coerce($this->as('POST', $plan . '/tables', ['shape' => 'round'])['tableId'] ?? self::fail(Json\encode($this->last())));
        }

        foreach ($seated as $who => $table) {
            $this->as('POST', $plan . '/guests/seat', ['guestId' => $who, 'kind' => 'table', 'placeId' => $tables[$table], 'seat' => null, 'justGuest' => true]);
            self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        }

        $this->as('PATCH', $plan . '/sharing', ['shared' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $guest = self::em()->find(Guest::class, $ada) ?? self::fail('no guest');
        $guest->markComingByGuest(false);
        self::em()->flush();
        self::em()->clear();

        $this->sendAt(self::DUE);

        $body = $this->emailTo('ada@example.test')->body;
        self::assertStringContainsString("Where your household sits\nEsi Mensah: Table 1\nYour guest: Table 2\n\nWho’s coming\n", $body, 'Kofi is not seated, so he has no line; Esi shares the freed seat\'s table and still has hers');
        self::assertStringNotContainsString('Your table', $body);
    }

    #[Test]
    public function aHouseholdWhoseHostsStoppedSharingTheTablesIsNotToldWhereItSits(): void
    {
        $this->publish();
        $ada = $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        $guest = self::em()->find(Guest::class, $ada) ?? self::fail('no guest');
        $esi = Guest::companionOf($guest, 'Esi Mensah', 'esi mensah', 1, null);
        self::em()->persist($esi);
        $guest->inviteAsHousehold(true);
        self::em()->flush();
        $esiId = $esi->getId()->toRfc4122();
        self::em()->clear();
        $plan = '/api/events/' . $this->eventId . '/seating-plan';
        $this->as('POST', $plan, ['roomName' => 'Main hall', 'widthCm' => 2400, 'lengthCm' => 1800]);
        self::assertSame(201, $this->statusCode(), Json\encode($this->last()));
        $table = Type\string()->coerce($this->as('POST', $plan . '/tables', ['shape' => 'round'])['tableId'] ?? self::fail(Json\encode($this->last())));
        $this->as('POST', $plan . '/guests/seat', ['guestId' => $esiId, 'kind' => 'table', 'placeId' => $table, 'seat' => null, 'justGuest' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $this->as('PATCH', $plan . '/sharing', ['shared' => true]);
        $this->as('PATCH', $plan . '/sharing', ['shared' => false]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $guest = self::em()->find(Guest::class, $ada) ?? self::fail('no guest');
        $guest->markComingByGuest(false);
        self::em()->flush();
        self::em()->clear();

        $this->sendAt(self::DUE);

        $body = $this->emailTo('ada@example.test')->body;
        self::assertStringNotContainsString('Where your household sits', $body);
        self::assertStringNotContainsString('Table 1', $body);
        self::assertStringContainsString("Who’s coming\nEsi Mensah\n", $body);
    }

    #[Test]
    public function aHouseholdWhoseNamedGuestIsComingIsStillToldWhoComesWithThem(): void
    {
        $this->publish();
        $ada = $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        $guest = self::em()->find(Guest::class, $ada) ?? self::fail('no guest');
        self::em()->persist(Guest::companionOf($guest, 'Esi Mensah', 'esi mensah', 1, null));
        $guest->inviteAsHousehold(true);
        self::em()->flush();
        self::em()->clear();

        $this->sendAt(self::DUE);

        $body = $this->emailTo('ada@example.test')->body;
        self::assertStringContainsString("Coming with you\nEsi Mensah\n", $body);
        self::assertStringNotContainsString('Who’s coming', $body);
    }

    #[Test]
    public function aHouseholdWithNoCompanionSeatedHasNoSeatingBlock(): void
    {
        $this->publish();
        $ada = $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);
        $guest = self::em()->find(Guest::class, $ada) ?? self::fail('no guest');
        self::em()->persist(Guest::companionOf($guest, 'Esi Mensah', 'esi mensah', 1, null));
        $guest->inviteAsHousehold(true);
        $guest->markComingByGuest(false);
        self::em()->flush();
        self::em()->clear();
        $plan = '/api/events/' . $this->eventId . '/seating-plan';
        $this->as('POST', $plan, ['roomName' => 'Main hall', 'widthCm' => 2400, 'lengthCm' => 1800]);
        $this->as('PATCH', $plan . '/sharing', ['shared' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        $this->sendAt(self::DUE);

        $body = $this->emailTo('ada@example.test')->body;
        self::assertStringNotContainsString('Where your household sits', $body);
        self::assertStringNotContainsString('Your table', $body);
    }

    #[Test]
    public function aTextHeldAtNoCreditsGoesOnceATopUpCoversIt(): void
    {
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001', GuestReply::Coming);
        $this->setCredits(0);

        $this->sendAt(self::DUE);
        self::assertSame([], $this->texted());
        self::assertSame([['email', 'sent', null], ['sms', 'pending', null]], $this->deliveriesOf($ada));

        $this->sendAt('2026-12-18T10:05:00Z', fn () => $this->setCredits(100000));
        self::assertSame(['+447700900001'], $this->texted());
        self::assertSame([['email', 'sent', null], ['sms', 'sent', null]], $this->deliveriesOf($ada));
    }

    #[Test]
    public function aBalanceThatCoversOneTextGoesFirstToTheGuestWithNoEmail(): void
    {
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001', GuestReply::Coming);
        self::mockTime(new DateTimeImmutable('2026-11-21T10:00:00Z'));
        $dayo = $this->add('Dayo Ade', null, '+447700900004', GuestReply::Coming);
        self::mockTime(new DateTimeImmutable(self::DUE));
        $this->setCredits($this->textCost($dayo, '+447700900004'));

        $this->sendAt(self::DUE);

        self::assertSame(['+447700900004'], $this->texted(), 'Ada said Coming first but has an email, so Dayo is texted first');
        self::assertSame([['email', 'sent', null], ['sms', 'pending', null]], $this->deliveriesOf($ada));
    }

    #[Test]
    public function partialTopUpsPrioritiseLateGuestsWithoutEmailInTheirEventsHeldQueueSlots(): void
    {
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        $ada = $this->add('Ada Obi', 'ada@example.test', '+447700900001');
        $kwame = $this->add('Kwame Mensah', 'kwame@example.test', '+447700900002');
        $joaquin = $this->add('Joaquin Ruiz', null, '+447700900003');
        $mei = $this->add('Mei Lin', null, '+447700900004');

        $eventId = $this->eventId;
        $this->eventId = $this->draft();
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        $dayo = $this->add('Dayo Ade', null, '+447700900005');
        $dayoCost = $this->textCost($dayo, '+447700900005');
        $this->eventId = $eventId;

        $this->setCredits(0);
        $this->sendAt(self::DUE);
        $this->sendAt('2026-12-18T10:01:00Z', fn () => $this->answer($ada, GuestReply::Coming));
        self::assertSame(['ada@example.test'], $this->emailed());
        $this->sendAt('2026-12-18T10:02:00Z', fn () => $this->answer($dayo, GuestReply::Coming));
        $this->sendAt('2026-12-18T10:03:00Z', fn () => $this->answer($kwame, GuestReply::Coming));
        self::assertSame(['kwame@example.test'], $this->emailed());
        $this->sendAt('2026-12-18T10:04:00Z', fn () => $this->answer($joaquin, GuestReply::Coming));
        $this->sendAt('2026-12-18T10:05:00Z', fn () => $this->answer($mei, GuestReply::Coming));

        foreach ([$ada, $dayo, $kwame, $joaquin, $mei] as $guest) {
            self::assertSame('credits', self::connection()->fetchOne(
                'SELECT held FROM notification_deliveries WHERE type = :type AND recipient_id = :guest AND channel = :channel',
                ['type' => BeforeYouCome::NAME, 'guest' => $guest, 'channel' => NotificationChannel::Sms->value],
            ));
        }

        $accountId = Uuid::fromString(Type\string()->coerce(self::connection()->fetchOne(
            'SELECT billing_account_id FROM subscriptions WHERE organisation_id = :organisation',
            ['organisation' => $this->organisation->getId()->toRfc4122()],
        )));
        $heldForCredits = self::service(HeldForCredits::class);
        $joaquinCost = $this->textCost($joaquin, '+447700900003');
        $meiCost = $this->textCost($mei, '+447700900004');

        $this->sendAt('2026-12-18T10:05:15Z', function () use ($heldForCredits, $accountId, $joaquinCost, $dayoCost): void {
            $this->setCredits($joaquinCost + $dayoCost);
            $heldForCredits->release($accountId);
        });

        self::assertSame(['+447700900003', '+447700900005'], Vec\map(
            self::service(RecordingTextMessageSender::class)->sent,
            static fn (array $text): string => $text['to'],
        ));

        $this->sendAt('2026-12-18T10:05:30Z', function () use ($heldForCredits, $accountId, $meiCost): void {
            $this->setCredits($meiCost);
            $heldForCredits->release($accountId);
        });

        self::assertSame(['+447700900004'], $this->texted());
        self::assertSame([['email', 'sent', null], ['sms', 'pending', null]], $this->deliveriesOf($ada));
        self::assertSame([['email', 'sent', null], ['sms', 'pending', null]], $this->deliveriesOf($kwame));
    }

    /** A reply-by date can't be the event's day, so the day's reminder is planned here as AnswerReminders plans one. */
    #[Test]
    public function aGuestAlsoDueAReminderThatMorningGetsOneMessage(): void
    {
        $this->publish();
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => 'Ada Obi', 'email' => 'ada@example.test', 'companions' => [['fullName' => 'Kemi Obi'], ['fullName' => null]]]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $ada = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        self::connection()->executeStatement("UPDATE guests SET invited_at = NOW(), reply = 'coming', replied_at = NOW() WHERE id = :id OR host_id = :id", ['id' => $ada]);
        self::em()->clear();
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        self::service(NotificationScheduler::class)->schedule(
            AnswerReminder::NAME,
            AnswerReminder::key($event, '2026-12-18'),
            $this->eventId . ':2026-12-18',
            AnswerReminderDates::trigger('2026-12-18'),
            GuestAudienceResolver::owing($event->getId(), [AnswerDue::Names]),
            ['eventId' => $this->eventId, 'day' => '2026-12-18', 'dues' => [AnswerDue::Names->value]],
            $event,
        );
        self::em()->clear();

        $this->sendAt(self::DUE);

        self::assertSame(['ada@example.test'], $this->emailed(), 'one message, not two');
        $email = $this->emailTo('ada@example.test');
        self::assertStringContainsString('before you come', $email->subject);
        self::assertStringContainsString("Coming with you\nKemi Obi\n1 more, not yet named", $email->body);
        self::assertMatchesRegularExpression('~Here is everything you need on the day\.\n\nYour hosts still need:\n- The names of the people coming with you\nAdd their names: \S+/i/' . \preg_quote($this->token($ada), '~') . '\n\nWhen\n~', $email->body);
        $html = Type\string()->coerce($email->html);
        $this->assertShowsEveryLine($email->body, $html);
        self::assertMatchesRegularExpression('~border:1px solid #E4E4EC;border-radius:12px;">.*Your hosts still need:.*<ul[^>]*><li[^>]*>The names of the people coming with you</li></ul>.*>Add their names</a>.*When~s', $html);
        self::assertSame(0, $this->send()['reached'], 'sent, with no delivery reported yet');
        self::assertSame(1, self::connection()->fetchOne("SELECT COUNT(*) FROM notification_deliveries WHERE recipient_id = :guest AND channel = 'email' AND status = 'sent' AND collapsed_into IS NOT NULL", ['guest' => $ada]));
    }

    #[Test]
    public function itsEmailGoesAsItsPlainTextThenItsHtmlWhichShowsEveryLineAndLoadsNothing(): void
    {
        $this->eventId = $this->draft('Africa/Lagos');
        $this->patch(['startsAt' => '2027-11-05T00:30', 'endsAt' => '2027-11-05T02:00']);
        $this->publish();
        self::connection()->executeStatement('UPDATE events SET venue_address = :address WHERE id = :id', ['address' => '222 Marylebone Road, London', 'id' => $this->eventId]);
        $ada = $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);

        $this->sendAt('2027-11-04T09:00:00Z');

        $notification = $this->emailTo('ada@example.test');
        $page = 'https://app.soirely.test/i/' . $this->token($ada);
        self::assertSame(Str\join([
            'Dear Ada Obi,',
            '',
            "Amara and Tobi's wedding is on Friday 5 Nov. Here is everything you need on the day.",
            '',
            'When',
            'Friday 5 Nov at 00:30',
            '',
            'Where',
            'The Grand Ballroom',
            '222 Marylebone Road, London',
            'Open in maps: https://www.google.com/maps/search/?api=1&query=222%20Marylebone%20Road%2C%20London',
            '',
            'Your check-in code',
            'Have it ready on your phone at the door.',
            'Show my check-in code: ' . $page,
            '',
            'My page: ' . $page,
            'Your page always shows the latest details. If you can no longer come, you can change your answer there.',
            '',
            'These links are yours alone, so please do not forward this email.',
            '',
            'To answer Funmi Adeyemi, reply on your page. This email cannot take replies.',
            '',
            'Stop emails from Ìrè Events: ' . Type\string()->coerce($notification->unsubscribe),
        ], "\n"), $notification->body, 'its plain-text part is sc-4329\'s, word for word');

        $sent = $this->mailed($notification);
        self::assertSame("Amara and Tobi's wedding on Friday 5 Nov: before you come", $sent->getSubject());
        self::assertSame($notification->body, $sent->getTextBody());
        $mime = $sent->toString();
        self::assertStringContainsString('Content-Type: multipart/alternative', $mime);
        self::assertLessThan(Str\search($mime, 'Content-Type: text/html') ?? self::fail('no HTML part'), Str\search($mime, 'Content-Type: text/plain') ?? self::fail('no text part'));

        $html = Type\string()->coerce($notification->html);
        $this->assertShowsEveryLine($notification->body, $html);
        self::assertStringNotContainsString('Your hosts still need', $html);

        foreach (['<img', '<link', '<style', '@font-face', 'url(', 'prefers-color-scheme'] as $loads) {
            self::assertStringNotContainsString($loads, $html);
        }

        self::assertStringContainsString('<meta name="color-scheme" content="light">', $html);
        self::assertSame(\substr_count($html, '<table'), \substr_count($html, '<table role="presentation"'));
        self::assertStringNotContainsString('font-family:', Str\replace($html, 'font-family:Arial, Helvetica, sans-serif;', ''));
    }

    #[Test]
    public function itsTwoButtonsOpenTheGuestsPageAndItsOtherLinksStayUnderlinedAndTall(): void
    {
        $this->publish();
        self::connection()->executeStatement('UPDATE events SET venue_address = :address WHERE id = :id', ['address' => '222 Marylebone Road, London', 'id' => $this->eventId]);
        $ada = $this->add('Ada Obi', 'ada@example.test', null, GuestReply::Coming);

        $this->sendAt(self::DUE);

        $html = Type\string()->coerce($this->emailTo('ada@example.test')->html);
        $page = \htmlspecialchars('https://app.soirely.test/i/' . $this->token($ada), \ENT_QUOTES | \ENT_HTML5);
        $buttons = Regex\every_match($html, '~<a href="([^"]+)" style="display:block;[^"]*text-decoration:none;">([^<]+)</a>~') ?? [];
        self::assertSame([[$page, 'Show my check-in code'], [$page, 'My page']], Vec\map($buttons, static fn (array $match): array => [$match[1], $match[2]]));

        $links = Regex\every_match($html, '~<a href="[^"]+" style="([^"]+)">([^<]+)</a>~') ?? [];
        $underlined = Vec\filter($links, static fn (array $match): bool => Str\contains($match[1], 'text-decoration:underline;'));
        self::assertSame(['Open in maps', 'Stop emails from Ìrè Events'], Vec\map($underlined, static fn (array $match): string => $match[2]));

        foreach ($underlined as $link) {
            self::assertStringContainsString('line-height:48px;', $link[1], $link[2] . ' is at least 44 tall');
        }
    }

    #[Test]
    public function itsInboxPreviewIsHiddenAndInTheGuestsLanguage(): void
    {
        $this->publish();
        $guests = [];

        foreach (['en', 'es', 'fr', 'pt'] as $locale) {
            $guests[$locale] = $this->add('Ada ' . $locale, $locale . '@example.test', null, GuestReply::Coming);
            self::connection()->executeStatement('UPDATE guests SET language = :language WHERE id = :id', ['language' => $locale, 'id' => $guests[$locale]]);
        }

        $this->sendAt(self::DUE);

        foreach (['en', 'es', 'fr', 'pt'] as $locale) {
            $html = Type\string()->coerce($this->emailTo($locale . '@example.test')->html);
            $preview = self::service(TranslatorInterface::class)->trans('before_you_come.email.preview', [], 'messages', $locale);
            self::assertStringContainsString('<html lang="' . $locale . '">', $html);
            self::assertStringContainsString('<div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;mso-hide:all;">' . \htmlspecialchars($preview, \ENT_QUOTES | \ENT_HTML5), $html);
            self::assertSame(1, \substr_count($html, \htmlspecialchars($preview, \ENT_QUOTES | \ENT_HTML5)), 'shown nowhere else');
        }
    }

    #[Test]
    public function aReminderTextDueWithItsWhatsAppGoesAsThatOneWhatsAppChargedOnce(): void
    {
        $dayo = $this->aGuestDueAReminderTextAndBeforeYouComesWhatsApp();
        $before = $this->holds();

        $this->sendAt(self::DUE);

        self::assertSame([], $this->texted(), 'no text beside the WhatsApp');
        self::assertCount(1, self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame('soirely_before_you_come', self::service(RecordingWhatsAppSender::class)->templates[0]['message']->name);
        $whatsApp = self::connection()->fetchOne("SELECT id FROM notification_deliveries WHERE type = :type AND recipient_id = :guest AND channel = 'whatsapp' AND status = 'sent'", ['type' => BeforeYouCome::NAME, 'guest' => $dayo]);
        self::assertIsString($whatsApp);
        self::assertSame([['sms', 'sent', $whatsApp]], $this->reminderDeliveriesOf($dayo), 'the reminder\'s text is recorded Sent with the WhatsApp');
        self::assertSame($before + 1, $this->holds(), 'credits set aside for one message');
    }

    #[Test]
    public function aReminderTextWhoseWhatsAppIsHeldForCreditsPastItsHourIsTooLateAndTheWhatsAppGoesOnATopUp(): void
    {
        $dayo = $this->aGuestDueAReminderTextAndBeforeYouComesWhatsApp();
        $before = $this->holds();
        $this->setCredits(0);

        $this->sendAt(self::DUE);
        self::assertSame([], $this->texted());
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates, 'the WhatsApp waits for credits');

        $this->sendAt('2026-12-18T11:05:00Z');
        self::assertSame([['sms', 'too_late', null]], $this->reminderDeliveriesOf($dayo), 'the reminder\'s text is Not sent: too late once its hour has passed');
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);

        $this->sendAt('2026-12-18T11:10:00Z', fn () => $this->setCredits(100000));
        self::assertSame([], $this->texted(), 'no text at all');
        self::assertCount(1, self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame('soirely_before_you_come', self::service(RecordingWhatsAppSender::class)->templates[0]['message']->name);
        self::assertSame([['sms', 'too_late', null]], $this->reminderDeliveriesOf($dayo));
        self::assertSame($before + 1, $this->holds(), 'credits set aside for the WhatsApp alone');
    }

    /** A guest with no email, invited by text, who agreed to WhatsApp, Coming with one companion unnamed, so a Reminders to answer text and Before you come's WhatsApp are both due on the day before. */
    private function aGuestDueAReminderTextAndBeforeYouComesWhatsApp(): string
    {
        $this->publish();
        $this->as('PUT', $this->switchPath() . '/texts', ['on' => true]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => 'Dayo Ade', 'email' => null, 'companions' => [['fullName' => null]]]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $dayo = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        self::connection()->executeStatement("UPDATE guests SET mobile = '+447700900004' WHERE id = :id", ['id' => $dayo]);
        self::em()->clear();
        $invited = $this->as('POST', '/api/events/' . $this->eventId . '/messages', ['kind' => 'invitation', 'audience' => 'chosen', 'guestIds' => [$dayo], 'channels' => ['sms']]);
        self::assertSame(202, $this->statusCode(), Json\encode($invited));
        $this->sendAt('2026-11-20T10:00:00Z');
        self::assertSame(['+447700900004'], $this->texted(), 'the invitation went by text');
        self::connection()->executeStatement("UPDATE guests SET reply = 'coming', replied_at = NOW() WHERE id = :id OR host_id = :id", ['id' => $dayo]);
        self::service(WhatsAppConsents::class)->byHost(self::em()->find(Guest::class, $dayo) ?? self::fail('no guest'), self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), WhatsAppConsentHow::InPerson);
        self::em()->clear();
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        self::service(NotificationScheduler::class)->schedule(
            AnswerReminder::NAME,
            AnswerReminder::key($event, '2026-12-18'),
            $this->eventId . ':2026-12-18',
            AnswerReminderDates::trigger('2026-12-18'),
            GuestAudienceResolver::owing($event->getId(), [AnswerDue::Names]),
            ['eventId' => $this->eventId, 'day' => '2026-12-18', 'dues' => [AnswerDue::Names->value]],
            $event,
        );
        self::em()->clear();

        return $dayo;
    }

    private function holds(): int
    {
        return Type\int()->coerce(self::connection()->fetchOne('SELECT COUNT(*) FROM usage_reservations'));
    }

    /** @return list<list<mixed>> */
    private function reminderDeliveriesOf(string $guestId): array
    {
        return self::connection()->fetchAllNumeric('SELECT channel, status, collapsed_into FROM notification_deliveries WHERE type = :type AND recipient_id = :guest', ['type' => AnswerReminder::NAME, 'guest' => $guestId]);
    }

    /** What one Before you come text to this guest costs, as the meter prices it. */
    private function textCost(string $guestId, string $number): int
    {
        $rendered = self::service(BeforeYouCome::class)->render(
            NotificationChannel::Sms,
            new Recipient(NotificationAudienceKind::Guest, Uuid::fromString($guestId), '', 'en', $number),
            [['eventId' => $this->eventId, 'kind' => BeforeYouCome::DAY, 'day' => '2026-12-18']],
        );
        $use = SmsMeteredUse::of($number, SmsSegmentCounter::count($rendered->body)->parts, UsageLine::Reminders) ?? self::fail('no price for ' . $number);

        return $use->quantity * self::service(UnitPricer::class)->in(self::service(Catalogue::class)->unitCosts(), $use);
    }

    /** @return list<string> each send still to go, by when it is due in UTC */
    private function pending(): array
    {
        return Type\vec(Type\string())->coerce(self::connection()->fetchFirstColumn(
            "SELECT to_char(due_at, 'YYYY-MM-DD HH24:MI:SS') FROM scheduled_notifications WHERE type = :type AND event_id = :event AND status = 'pending' ORDER BY due_at",
            ['type' => BeforeYouCome::NAME, 'event' => $this->eventId],
        ));
    }

    /** @return array<string, mixed> */
    private function row(): array
    {
        $card = $this->as('GET', '/api/events/' . $this->eventId . '/automatic-messages');
        self::assertSame(200, $this->statusCode(), Json\encode($card));

        return Iter\first(Vec\filter(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($card['rows'] ?? []),
            static fn (array $row): bool => 'beforeYouCome' === $row['key'],
        )) ?? self::fail('no Before you come row');
    }

    /** Every line of the plain-text part, a link by its words, in the HTML part in the same order. */
    private function assertShowsEveryLine(string $body, string $html): void
    {
        $text = \html_entity_decode(Regex\replace($html, '~<[^>]+>~', "\n"), \ENT_QUOTES | \ENT_HTML5);
        $at = 0;

        foreach (Str\split($body, "\n") as $line) {
            if ('' === $line) {
                continue;
            }

            $words = Regex\first_match($line, '~^(.+): https?://\S+$~')[1] ?? Str\strip_prefix($line, '- ');
            $found = Str\search($text, $words, $at);
            self::assertNotNull($found, 'the HTML part shows "' . $words . '" after the line before it');
            $at = $found + Str\length($words);
        }
    }

    private function mailed(RenderedNotification $notification): Email
    {
        $sent = null;
        $mailer = $this->createStub(MailerInterface::class);
        $mailer->method('send')->willReturnCallback(static function (RawMessage $message) use (&$sent): void {
            $sent = $message;
        });
        new EmailSender($mailer, 'hello@soirely.com', self::service(MemberEmailHtml::class))->send(
            Uuid::v7(),
            new Recipient(NotificationAudienceKind::Guest, Uuid::v7(), 'Ada', 'en', 'ada@example.test'),
            NotificationCategory::Messages,
            $notification,
        );

        return Type\instance_of(Email::class)->coerce($sent);
    }

    /** @return array<string, mixed> */
    private function send(): array
    {
        $send = $this->as('GET', '/api/events/' . $this->eventId . '/messages/automatic/before-you-come');
        self::assertSame(200, $this->statusCode(), Json\encode($send));

        return Type\dict(Type\string(), Type\mixed())->coerce($send['send'] ?? null);
    }

    private function switchPath(): string
    {
        return '/api/events/' . $this->eventId . '/automatic-messages/before-you-come';
    }

    /** @param (callable(): void)|null $then done at that time, before the worker runs */
    private function sendAt(string $at, ?callable $then = null): void
    {
        self::service(RecordingEmailSender::class)->sent = [];
        self::service(RecordingTextMessageSender::class)->sent = [];
        self::service(RecordingWhatsAppSender::class)->templates = [];
        self::mockTime(new DateTimeImmutable($at));

        if (null !== $then) {
            $then();
        }

        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 100 && $worker->step()) {
            ++$steps;
        }

        self::em()->clear();
    }

    private function answer(string $guestId, GuestReply $reply): void
    {
        self::em()->clear();
        (self::em()->find(Guest::class, $guestId) ?? self::fail('no guest'))->reply($reply, new DateTimeImmutable(), GuestReplySource::Host);
        self::em()->flush();
        self::em()->clear();
    }

    /** @return list<string> */
    private function emailed(): array
    {
        return Vec\sort(Vec\map(
            Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => NotificationAudienceKind::Guest === $sent['recipient']->kind),
            static fn (array $sent): string => (string) $sent['recipient']->emailAddress,
        ));
    }

    private function emailTo(string $address): RenderedNotification
    {
        foreach (self::service(RecordingEmailSender::class)->sent as $sent) {
            if ($address === $sent['recipient']->emailAddress) {
                return $sent['notification'];
            }
        }

        self::fail('No email to ' . $address);
    }

    /** @return list<string> */
    private function texted(): array
    {
        return Vec\sort(Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): string => $one['to']));
    }

    private function textTo(string $number): string
    {
        $sent = Iter\first(Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $one): bool => $number === $one['to'])) ?? self::fail('No text to ' . $number);

        return Type\string()->coerce($sent['body']);
    }

    /** @return list<array{mixed, mixed, mixed}> the host's channel, state and hold for the guest */
    private function shownTo(string $guestId): array
    {
        $deliveries = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->send()['deliveries'] ?? null);

        return Vec\map(
            Vec\filter($deliveries, static fn (array $delivery): bool => $guestId === $delivery['guestId']),
            static fn (array $delivery): array => [$delivery['channel'], $delivery['state'], $delivery['held'] ?? null],
        );
    }

    /** @return list<array{string, string, ?string}> */
    private function deliveriesOf(string $guestId): array
    {
        return Vec\map(
            self::connection()->fetchAllAssociative(
                'SELECT channel, status, not_sent_reason FROM notification_deliveries WHERE type = :type AND recipient_id = :guest ORDER BY channel, created_at',
                ['type' => BeforeYouCome::NAME, 'guest' => $guestId],
            ),
            static fn (array $row): array => [Type\string()->coerce($row['channel']), Type\string()->coerce($row['status']), Type\nullable(Type\string())->coerce($row['not_sent_reason'])],
        );
    }

    private function add(string $name, ?string $email, ?string $mobile = null, ?GuestReply $reply = null): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        self::em()->clear();
        $guest = self::em()->find(Guest::class, $id) ?? self::fail('no guest');

        if (null !== $mobile) {
            $guest->setMobile($mobile);
        }

        if (null !== $reply) {
            $guest->reply($reply, new DateTimeImmutable(), GuestReplySource::Host);
        }

        self::em()->flush();
        self::em()->clear();

        return $id;
    }

    private function token(string $guestId): string
    {
        return (string) (self::em()->find(Guest::class, $guestId) ?? self::fail('no guest'))->getLinkToken();
    }

    private function setCredits(int $credits): void
    {
        self::connection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    private function draft(string $timeZone = 'Europe/London'): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => "Amara and Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2026-12-19T16:00', 'endsAt' => '2026-12-20T02:00', 'timeZone' => $timeZone, 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::connection()->executeStatement('UPDATE events SET hosts = :hosts, venue_name = :venue WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'venue' => 'The Grand Ballroom', 'id' => $id]);
        self::em()->clear();

        return $id;
    }

    private function publish(): void
    {
        $this->as('POST', '/api/events/' . $this->eventId . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
        self::connection()->executeStatement('UPDATE events SET answer_reminder_texts = true WHERE id = :id', ['id' => $this->eventId]);
    }

    /** @param array<string, mixed> $fields */
    private function patch(array $fields): void
    {
        $path = '/api/events/' . $this->eventId;
        $this->as('GET', $path);
        $tag = (string) $this->client->getResponse()->headers->get('ETag');
        $this->as('PATCH', $path, $fields, $tag);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));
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
    private function as(string $method, string $path, ?array $body = null, ?string $ifMatch = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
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
