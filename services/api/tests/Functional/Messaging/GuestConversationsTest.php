<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\Conversations\EventReplyAddresses;
use App\Domain\Messaging\Conversations\InboundRecorder;
use App\Domain\Messaging\Conversations\Model\InboundMatch;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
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
use App\Enum\GuestChannel;
use App\Enum\GuestSuppressionReason;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use App\Enum\MailEventKind;
use App\Enum\MembershipStatus;
use App\Enum\NotificationAudienceKind;
use App\Enum\SeededRole;
use App\Enum\TextPayer;
use App\Enum\WhatsAppConsentHow;
use App\Integrations\Twilio\TwilioSignature;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\HeldInboundMail;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Fixtures\Ses\SesReceipt;
use App\Tests\Fixtures\Ses\SnsPost;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use App\Tests\Traits\ReportsMail;
use DateInterval;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use Monolog\Handler\TestHandler;
use Monolog\Level;
use Monolog\Logger;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Dict;
use Psl\File;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Bundle\FrameworkBundle\Console\Application;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\Mime\Email;

final class GuestConversationsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;
    use ReportsMail;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';
    private const string SMS_PATH = '/api/webhooks/sms/inbound';
    private const string NUMBER = '+2348031234567';

    private User $owner;
    private Organisation $organisation;
    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:00+00:00'));
        $this->owner = $this->account('owner@ire.events');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->live("Amara & Tobi's wedding");
    }

    #[Test]
    public function writingControlsRefusePageSendsWithoutRemovingTheHostsMessages(): void
    {
        $guest = $this->add('Emeka Nwosu', null);
        $this->answer($guest, ['channels' => []]);
        $link = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link');
        $token = Str\after(Type\string()->coerce($link['url'] ?? null), '/i/') ?? self::fail('no token');
        $conversation = $this->conversations() . '/guest:' . $guest;
        $settings = '/api/events/' . $this->eventId . '/guest-page-writing';
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);

        $event = $this->as($viewer, 'GET', '/api/events/' . $this->eventId)['event'];
        self::assertTrue(Type\shape(['guestsCanWrite' => Type\bool()], true)->coerce($event)['guestsCanWrite']);
        $originalTag = $this->client->getResponse()->headers->get('ETag');
        self::assertNotNull($originalTag);
        foreach ([true, false] as $stopped) {
            $this->as($viewer, 'PUT', $conversation . '/page-writing', ['stopped' => $stopped]);
            self::assertSame(403, $this->statusCode());
        }
        $this->as($viewer, 'PUT', $settings, ['enabled' => false]);
        self::assertSame(403, $this->statusCode());

        $stop = $this->as($this->owner, 'PUT', $conversation . '/page-writing', ['stopped' => true])['stop'];
        self::assertSame([
            'at' => '2026-11-21T13:20:00+00:00',
            'by' => $this->owner->getName(),
            'byYou' => true,
        ], $stop);
        self::assertSame(403, $this->sendFromGuestPage($token));
        self::assertSame('You cannot send messages from this guest page.', $this->last()['detail'] ?? null);
        $this->client->request('POST', '/api/guest-links/page', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => $token]));
        self::assertSame(200, $this->statusCode());
        self::assertFalse($this->last()['canWrite']);
        self::assertCount(1, Type\vec(Type\mixed())->coerce($this->last()['hostMessages']));

        $stop = $this->as($viewer, 'GET', $conversation)['pageWritingStop'];
        self::assertSame(false, Type\shape(['byYou' => Type\bool()], true)->coerce($stop)['byYou']);
        $event = $this->as($this->owner, 'PUT', $settings, ['enabled' => false])['event'];
        self::assertSame(false, Type\shape(['guestsCanWrite' => Type\bool()], true)->coerce($event)['guestsCanWrite']);
        $savedTag = $this->client->getResponse()->headers->get('ETag');
        self::assertNotNull($savedTag);
        self::assertNotSame($originalTag, $savedTag);
        self::assertSame(['stop' => null], $this->as($this->owner, 'PUT', $conversation . '/page-writing', ['stopped' => false]));
        self::assertSame(403, $this->sendFromGuestPage($token));
        self::assertSame('You cannot send messages from this guest page.', $this->last()['detail'] ?? null);
        self::assertSame(0, $this->pageMessageCount());

        $event = $this->as($this->owner, 'PUT', $settings, ['enabled' => true])['event'];
        self::assertSame(true, Type\shape(['guestsCanWrite' => Type\bool()], true)->coerce($event)['guestsCanWrite']);
        self::assertSame(201, $this->sendFromGuestPage($token));
        self::assertSame(1, $this->pageMessageCount());
    }

    #[Test]
    public function pageHistoryUsesTheInvitationAndSurvivesReplacingItsLink(): void
    {
        $id = $this->add('Emeka Nwosu', null);
        $otherId = $this->add('Ada Okafor', null);
        $token = $this->guest($id)->getLinkToken() ?? self::fail('no guest link');
        $otherToken = $this->guest($otherId)->getLinkToken() ?? self::fail('no other guest link');
        $history = [];
        foreach (['Where should I park?', 'Can I arrive early?'] as $text) {
            self::assertSame(201, $this->sendFromGuestPage($token, $text));
            $saved = $this->last();
            $history[] = ['id' => $saved['id'], 'at' => $saved['receivedAt'], 'text' => $text];
        }

        self::service(InboundRecorder::class)->record(
            new InboundMatch($this->eventId, $id, 1),
            InboundChannel::Email,
            InboundKind::Message,
            'emeka@example.org',
            'Private email',
        );

        $senderId = Type\string()->coerce($history[0]['id']);
        $this->as($this->owner, 'PUT', $this->conversations() . '/guest:' . $id . '/senders/' . $senderId, ['guestId' => $otherId]);
        self::assertSame(404, $this->statusCode());

        $this->client->jsonRequest('POST', '/api/guest-links/page', ['token' => $otherToken]);
        self::assertSame(200, $this->statusCode());
        self::assertSame([], $this->last()['guestMessages']);

        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests/' . $id . '/link/replace');
        self::assertSame(204, $this->statusCode());
        self::em()->clear();
        $replacement = $this->guest($id)->getLinkToken() ?? self::fail('no replacement link');
        $this->client->jsonRequest('POST', '/api/guest-links/page', ['token' => $token]);
        self::assertSame(404, $this->statusCode());

        $this->client->jsonRequest('POST', '/api/guest-links/page', ['token' => $replacement]);
        self::assertSame(200, $this->statusCode());
        self::assertSame($history, $this->last()['guestMessages']);

        $this->as($this->owner, 'PUT', $this->conversations() . '/guest:' . $id . '/page-writing', ['stopped' => true]);
        self::assertSame(200, $this->statusCode());
        $this->client->jsonRequest('POST', '/api/guest-links/page', ['token' => $replacement]);
        self::assertFalse($this->last()['canWrite']);
        self::assertSame($history, $this->last()['guestMessages']);

        $this->as($this->owner, 'PUT', $this->conversations() . '/guest:' . $id . '/page-writing', ['stopped' => false]);
        $this->as($this->owner, 'PUT', '/api/events/' . $this->eventId . '/guest-page-writing', ['enabled' => false]);
        self::assertSame(200, $this->statusCode());
        $this->client->jsonRequest('POST', '/api/guest-links/page', ['token' => $replacement]);
        self::assertFalse($this->last()['canWrite']);
        self::assertSame($history, $this->last()['guestMessages']);
    }

    #[Test]
    public function aFreshInvitationOnlyOffersWritingWithinTheMessagingWindow(): void
    {
        $guest = $this->guest($this->add('Emeka Nwosu', null));
        $token = $guest->getLinkToken() ?? self::fail('no guest link');
        $cutoff = $guest->getEvent()->getEndsAt()->add(new DateInterval('P30D'));
        self::assertSame(201, $this->sendFromGuestPage($token));

        foreach ([true, false] as $canWrite) {
            self::mockTime($canWrite ? $cutoff->sub(new DateInterval('PT1S')) : $cutoff);
            $this->client->request('POST', '/api/guest-links/page', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => $token]));
            self::assertSame(200, $this->statusCode());
            self::assertSame($canWrite, $this->last()['canWrite']);
            self::assertSame([], $this->last()['hostMessages']);
            self::assertCount($canWrite ? 1 : 0, Type\vec(Type\mixed())->coerce($this->last()['guestMessages']));
        }
    }

    #[Test]
    public function theSixthPageMessageIsRefusedButTheReplacementTokenGetsFive(): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:17Z'));
        $id = $this->add('Emeka Nwosu', null);
        $token = $this->guest($id)->getLinkToken() ?? self::fail('no guest link');
        self::assertSame(422, $this->sendFromGuestPage($token, '   '));
        self::assertSame(422, $this->sendFromGuestPage($token, Str\repeat('é', 1001)));
        for ($send = 0; $send < 5; ++$send) {
            self::assertSame(201, $this->sendFromGuestPage($token, Str\repeat('é', 1000)), Json\encode($this->last()));
        }
        self::assertSame(429, $this->sendFromGuestPage($token));
        self::assertSame('3600', $this->client->getResponse()->headers->get('Retry-After'));
        self::assertSame('Too many tries. Try again at 14:21 UTC.', $this->last()['detail']);
        self::assertSame(5, $this->pageMessageCount());

        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests/' . $id . '/link/replace');
        self::assertSame(204, $this->statusCode());
        self::em()->clear();
        $replacement = $this->guest($id)->getLinkToken() ?? self::fail('no replacement link');
        self::assertSame(404, $this->sendFromGuestPage($token));
        self::assertSame(201, $this->sendFromGuestPage($replacement));

        $row = $this->row($this->as($this->owner, 'GET', $this->conversations()), 'guest:' . $id);
        self::assertSame('needsYou', $row['section']);
        self::assertSame('page', $row['channel']);
        self::assertSame(6, $this->pageMessageCount());
    }

    #[Test]
    public function theEventLimitSpansItsLinksAndBothLimitsUseTheLaterRetry(): void
    {
        for ($guest = 0; $guest < 19; ++$guest) {
            $id = $this->add('Guest ' . (string) $guest, null);
            $token = $this->guest($id)->getLinkToken() ?? self::fail('no guest link');
            for ($send = 0; $send < 5; ++$send) {
                self::assertSame(201, $this->sendFromGuestPage($token));
            }
        }

        self::mockTime(new DateTimeImmutable('2026-11-21T13:50:00+00:00'));
        $id = $this->add('Late guest', null);
        $token = $this->guest($id)->getLinkToken() ?? self::fail('no guest link');
        for ($send = 0; $send < 5; ++$send) {
            self::assertSame(201, $this->sendFromGuestPage($token));
        }
        self::assertSame(429, $this->sendFromGuestPage($token));
        self::assertSame('3600', $this->client->getResponse()->headers->get('Retry-After'));
        self::assertSame('Too many tries. Try again at 14:50 UTC.', $this->last()['detail']);

        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests/' . $id . '/link/replace');
        self::assertSame(204, $this->statusCode());
        self::em()->clear();
        $replacement = $this->guest($id)->getLinkToken() ?? self::fail('no replacement link');
        self::assertSame(429, $this->sendFromGuestPage($replacement));
        self::assertSame('1800', $this->client->getResponse()->headers->get('Retry-After'));
        self::assertSame('Too many tries. Try again at 14:20 UTC.', $this->last()['detail']);
        self::assertSame(100, $this->pageMessageCount());

        $fullEvent = $this->eventId;
        $this->eventId = $this->live('Another wedding');
        $other = $this->guest($this->add('Another guest', null))->getLinkToken() ?? self::fail('no guest link');
        self::assertSame(201, $this->sendFromGuestPage($other));
        $this->eventId = $fullEvent;

        self::mockTime(new DateTimeImmutable('2026-11-21T14:20:00+00:00'));
        for ($send = 0; $send < 5; ++$send) {
            self::assertSame(201, $this->sendFromGuestPage($replacement));
        }
        self::assertSame(429, $this->sendFromGuestPage($replacement));
        self::assertSame(105, $this->pageMessageCount());
    }

    #[Test]
    public function aReplyToTheEventsAddressLandsOnTheGuestAndWaits(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'Emeka@Example.test');

        self::assertSame(200, $this->mail('emeka@example.test', 'Can I bring my sister?'));

        $list = $this->as($this->owner, 'GET', $this->conversations());
        $row = $this->row($list, 'guest:' . $emeka);
        self::assertSame('needsYou', $row['section']);
        self::assertSame('email', $row['channel']);
        self::assertSame('Can I bring my sister?', $row['firstLine']);
        self::assertSame('Emeka@Example.test', $row['address']);
        self::assertSame(1, $list['waiting']);
        self::assertSame(['waiting' => 1, 'notMatched' => 0], $this->as($this->owner, 'GET', $this->conversations() . '/counts'));
    }

    #[Test]
    public function theSameMailTwiceIsKeptOnce(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');

        $this->mail('emeka@example.test', 'Hello', 'message-1');
        $this->mail('emeka@example.test', 'Hello', 'message-1');

        self::assertCount(1, $this->items($emeka));
    }

    #[Test]
    public function anAnswerWithNoChannelAppearsOnlyOnItsRecipientsPage(): void
    {
        $recipient = $this->add('Emeka Nwosu', null);
        $another = $this->add('Kemi Bello', null);
        $this->answer($recipient, ['channels' => []]);

        foreach ([$recipient => ['Of course.'], $another => []] as $id => $expected) {
            $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/guests/' . $id . '/link');
            $url = Type\string()->coerce($this->last()['url'] ?? null);
            $token = Str\after($url, '/i/') ?? self::fail('no token');
            $this->client->request('POST', '/api/guest-links/page', server: [
                'CONTENT_TYPE' => 'application/json',
            ], content: Json\encode(['token' => $token]));

            self::assertSame(200, $this->statusCode());
            $messages = Type\vec(Type\shape(['text' => Type\string()], true))->coerce($this->last()['hostMessages'] ?? null);
            self::assertSame($expected, Vec\map($messages, static fn (array $message): string => $message['text']));
        }
    }

    #[Test]
    public function onlyTheGuestsVisiblePageKeepsTheFirstLook(): void
    {
        $guest = $this->add('Emeka Nwosu', null);
        $this->answer($guest, ['channels' => []]);
        $answer = Type\shape(['id' => Type\string()], true)->coerce($this->items($guest)[0]);
        $link = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link');
        $token = Str\after(Type\string()->coerce($link['url'] ?? null), '/i/') ?? self::fail('no token');
        $body = ['token' => $token, 'messages' => [$answer['id']]];
        $seen = '/api/guest-links/messages/seen';

        $this->client->request('POST', '/api/guest-links/page', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => $token]));
        self::assertSame(200, $this->statusCode());
        self::assertNull($this->items($guest)[0]['pageSeenAt']);

        $this->as($this->owner, 'POST', $seen, $body);
        self::assertSame(204, $this->statusCode());
        self::assertNull($this->items($guest)[0]['pageSeenAt']);

        $this->client->request('POST', $seen, server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode($body));
        self::assertSame(204, $this->statusCode());
        $first = Type\string()->coerce($this->items($guest)[0]['pageSeenAt']);

        self::mockTime(new DateTimeImmutable('2026-11-21T16:20:00+00:00'));
        $this->client->request('POST', $seen, server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode($body));
        self::assertSame(204, $this->statusCode());
        self::assertSame($first, $this->items($guest)[0]['pageSeenAt']);
    }

    #[Test]
    public function htmlOnlyMailKeepsPlainTextAndOnlyTheAttachmentCount(): void
    {
        $guest = $this->add('Emeka Nwosu', 'emeka@example.test');
        $email = new Email()->html('<p>Parking &amp; access?</p><p>Thanks!</p>')->attach('asdf', 'map.pdf', 'application/pdf')->attach('png', 'photo.png', 'image/png');
        self::assertSame(200, $this->mail('emeka@example.test', '', email: $email));

        $items = $this->items($guest);
        self::assertCount(1, $items);
        self::assertSame(["Parking & access?\nThanks!", 2], [$items[0]['text'], $items[0]['attachmentsDropped']]);
    }

    #[Test]
    public function mailSnsDidNotSignIsRefusedAndMailToNoEventIsDropped(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        self::assertSame(401, $this->mail('emeka@example.test', 'Hello', changed: ['Signature' => 'bm90IGl0']));
        self::assertSame(401, $this->mail('emeka@example.test', 'Hello', changed: ['TopicArn' => SnsPost::EVENTS]));
        self::assertSame(200, $this->mail('emeka@example.test', 'Hello', mailbox: Str\repeat('a', 32)));
        self::assertSame(0, $this->inboundCount());
    }

    #[Test]
    public function aReplyLeftInTheBucketIsRecordedOnceAndItsRawMailDeleted(): void
    {
        $guest = $this->add('Emeka Nwosu', 'emeka@example.test');
        $bucket = $this->bucketWith('m-1');

        self::assertSame(200, $this->noticeOf('m-1'));
        self::assertSame([], $bucket->held);
        self::assertSame(200, $this->noticeOf('m-1'), 'SNS is not made to try again for mail already gone');

        self::assertSame(1, $this->inboundCount());
        self::assertSame(['Is there parking?'], Vec\map($this->items($guest), static fn (array $item): mixed => $item['text']));
    }

    #[Test]
    public function aReplyTheBucketCannotGiveYetIsAskedForAgain(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $bucket = $this->bucketWith('m-1');
        $bucket->reads = false;

        self::assertSame(503, $this->noticeOf('m-1'));
        self::assertSame(0, $this->inboundCount());

        $bucket->reads = true;
        self::assertSame(200, $this->noticeOf('m-1'));
        self::assertSame(1, $this->inboundCount());
    }

    #[Test]
    public function aNoticeOfMailAlreadyGoneIsAnsweredAndRecordsNothing(): void
    {
        self::assertSame(200, $this->noticeOf('m-1'));
        self::assertSame(0, $this->inboundCount());
    }

    #[Test]
    public function rawMailThatCouldNotBeDeletedIsRecordedOnceAndGoneWithinSevenDays(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $bucket = $this->bucketWith('m-1');
        $bucket->deletes = false;

        self::assertSame(200, $this->noticeOf('m-1'));
        self::assertSame(200, $this->noticeOf('m-1'));

        self::assertSame(1, $this->inboundCount());
        $bucket->deletes = true;
        $this->assertGoneWithinSevenDays($bucket);
        self::assertSame(1, $this->inboundCount(), 'the conversation keeps the reply');
    }

    #[Test]
    public function aRefusedReplysRawMailIsGoneWithinSevenDays(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $bucket = $this->bucketWith('m-1');

        self::assertSame(200, $this->noticeOf('m-1', 'FAIL'));

        self::assertSame(0, $this->inboundCount());
        $this->assertGoneWithinSevenDays($bucket);
    }

    #[Test]
    public function rawRepliesAreErasedEveryHour(): void
    {
        self::assertContains(
            '7 * * * * php /app/bin/console app:mail:erase-raw-replies --no-interaction',
            Str\split(File\read(__DIR__ . '/../../../config/crontab'), "\n"),
        );
    }

    #[Test]
    public function anErasureTheBucketRefusesFailsAndLogsTheErrorOpsLookFor(): void
    {
        $bucket = $this->bucketWith('m-1');
        $bucket->deletes = false;
        $logs = new TestHandler();
        self::serviceById('logger', Logger::class)->pushHandler($logs);
        self::mockTime(new DateTimeImmutable('2026-11-27T14:20:00+00:00'));

        self::assertSame(Command::FAILURE, $this->eraseRawReplies()->getStatusCode());
        self::assertTrue($logs->hasRecordThatContains("Guests' raw replies due for deletion are still held", Level::Error));
        self::assertCount(1, $bucket->held);
    }

    private function eraseRawReplies(): CommandTester
    {
        $tester = new CommandTester(new Application(self::$kernel ?? self::bootKernel())->find('app:mail:erase-raw-replies'));
        $tester->execute([]);

        return $tester;
    }

    private function assertGoneWithinSevenDays(HeldInboundMail $bucket): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-27T13:19:59+00:00'));
        self::assertStringContainsString('Erased 0 raw replies.', $this->eraseRawReplies()->getDisplay(), 'ops can still read it');
        self::mockTime(new DateTimeImmutable('2026-11-27T14:20:00+00:00'));
        $run = $this->eraseRawReplies();
        self::assertSame(Command::SUCCESS, $run->getStatusCode());
        self::assertStringContainsString('Erased 1 raw replies.', $run->getDisplay());
        self::assertSame([], $bucket->held);
    }

    private function bucketWith(string $key): HeldInboundMail
    {
        $bucket = self::service(HeldInboundMail::class);
        $raw = new Email()->from('emeka@example.test')->to($this->replyAddress())->subject('Re: The wedding')->text('Is there parking?')->toString();
        $bucket->held[$key] = ['raw' => $raw, 'received' => new DateTimeImmutable('2026-11-21T13:20:00+00:00')];

        return $bucket;
    }

    /** @return int the answer to SES's notice of a mail it left in the bucket */
    private function noticeOf(string $key, string $spam = 'PASS'): int
    {
        $this->client->request('POST', '/api/webhooks/mail/inbound', server: ['CONTENT_TYPE' => 'text/plain; charset=UTF-8'], content: SnsPost::notification(SesReceipt::stored($key, $this->replyAddress(), $key, $spam), SnsPost::INBOUND));

        return $this->statusCode();
    }

    /** @return iterable<string, array{string, string, int}> */
    public static function verdicts(): iterable
    {
        yield 'spam' => ['FAIL', 'PASS', 0];
        yield 'a virus' => ['PASS', 'FAIL', 0];
        yield 'never checked for spam' => ['PROCESSING_FAILED', 'PASS', 0];
        yield 'never checked for viruses' => ['PASS', 'PROCESSING_FAILED', 0];
        yield 'SES cannot tell' => ['GRAY', 'PASS', 1];
    }

    #[Test]
    #[DataProvider('verdicts')]
    public function mailThatFailsTheSpamOrVirusCheckIsNotStored(string $spam, string $virus, int $stored): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        self::assertSame(200, $this->mail('emeka@example.test', 'Hello', spam: $spam, virus: $virus));
        self::assertSame($stored, $this->inboundCount());
    }

    #[Test]
    public function aSenderNoGuestMatchesIsChosenAndTheirLaterMessagesLandOnTheGuest(): void
    {
        $kemi = $this->add('Kemi Bello', 'kemi@example.test');
        $this->mail('kemi.work@example.test', 'Is there parking?');

        $list = $this->as($this->owner, 'GET', $this->conversations());
        self::assertSame(['waiting' => 0, 'notMatched' => 1], ['waiting' => $list['waiting'], 'notMatched' => $list['notMatched']]);
        $sender = Vec\values(Vec\filter($this->rows($list), static fn (array $row): bool => 'sender' === $row['kind']))[0] ?? self::fail('no sender');
        self::assertSame('notMatched', $sender['tag']);
        self::assertSame('needsYou', $sender['section']);

        $this->as($this->owner, 'PUT', '/api/events/' . $this->eventId . '/conversations/' . $sender['key'] . '/guest', ['guestId' => $kemi]);
        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));

        $this->mail('kemi.work@example.test', 'Also, a plus one?');

        self::assertSame(['Is there parking?', 'Also, a plus one?'], Vec\map($this->items($kemi), static fn (array $item): mixed => $item['text']));
        self::assertSame('kemi@example.test', $this->guestEmail($kemi));
        self::assertSame([['matched' => 'byHand', 'address' => 'kemi.work@example.test']], Vec\map($this->senders($kemi), static fn (array $one): array => Dict\select_keys($one, ['matched', 'address'])));
        self::assertSame(['waiting' => 1, 'notMatched' => 0], $this->as($this->owner, 'GET', $this->conversations() . '/counts'));

        $sent = $this->as($this->owner, 'POST', $this->conversations() . '/guest:' . $kemi . '/answer', ['message' => 'Yes, there is parking.'], 'answer-to-work');
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->work();
        $notices = Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $one): bool => NotificationAudienceKind::Guest === $one['recipient']->kind);
        self::assertSame(['kemi.work@example.test'], Vec\map($notices, static fn (array $one): ?string => $one['recipient']->emailAddress));
        self::assertSame('kemi@example.test', $this->guestEmail($kemi));
    }

    #[Test]
    public function laterMailFallsBackToAddressMatchingWhenTheRememberedGuestWasRemoved(): void
    {
        $sender = 'sender@example.test';
        $guest = $this->add('Kemi Bello', null);
        $this->mail($sender, 'First question');
        $rows = $this->rows($this->as($this->owner, 'GET', $this->conversations()));
        $key = Type\string()->coerce($rows[0]['key']);
        $this->as($this->owner, 'PUT', $this->conversations() . '/' . $key . '/guest', ['guestId' => $guest]);
        self::assertSame(204, $this->statusCode());
        $removed = self::em()->find(Guest::class, $guest) ?? self::fail('no guest');
        $removed->remove(new DateTimeImmutable('2026-11-21T13:20:00+00:00'), null);
        self::em()->flush();
        $active = $this->add('Marta Silva', $sender);

        $this->mail($sender, 'Second question');

        self::assertSame(['Second question'], Vec\map($this->items($active), static fn (array $item): mixed => $item['text']));
    }

    #[Test]
    public function whatsAppHelpIsAnUnansweredGuestMessage(): void
    {
        $guest = $this->addWithSharedNumber('Kemi Bello');
        $this->whatsApp('wamid.help', body: 'Help');

        $items = $this->items($guest);
        self::assertSame(['Help'], Vec\map($items, static fn (array $item): mixed => $item['text']));
        self::assertSame(['waiting' => 1, 'notMatched' => 0], $this->as($this->owner, 'GET', $this->conversations() . '/counts'));
    }

    #[Test]
    public function aTextLandsOnTheGuestAddedLastWhenTwoShareTheNumber(): void
    {
        $first = $this->add('Ada Okafor', null);
        $this->changeMobile($first, self::NUMBER);
        self::mockTime(new DateTimeImmutable('2026-11-21T13:30:00+00:00'));
        $second = $this->add('Obi Okafor', null);
        $this->changeMobile($second, self::NUMBER);

        $this->text(self::NUMBER, 'We are on our way', 'SM1');

        self::assertCount(0, $this->items($first));
        self::assertSame(['We are on our way'], Vec\map($this->items($second), static fn (array $item): mixed => $item['text']));
        $shared = $this->senders($second)[0] ?? self::fail('no shared sender');
        self::assertSame(['shared', 2], [$shared['matched'], $shared['sharedBy']]);

        $this->as($this->owner, 'PUT', $this->conversations() . '/guest:' . $second . '/senders/' . Type\string()->coerce($shared['senderId']), ['guestId' => $first]);
        self::assertSame(204, $this->statusCode(), Json\encode($this->last()));
        self::assertSame([], $this->items($second));
        self::assertSame('byHand', ($this->senders($first)[0] ?? self::fail('not moved'))['matched']);

        $this->text(self::NUMBER, 'See you soon', 'SM-same-event');
        $this->assertPhoneRoute('sms:SM-same-event', $this->eventId, $first, 2);
    }

    #[Test]
    public function aTextFromANumberOnNoGuestKeepsNothing(): void
    {
        $this->text('+2348099999999', 'Who is this?', 'SM2');

        self::assertSame(0, $this->inboundCount());
    }

    #[Test]
    public function aLaterSuccessfulTextPicksItsEventPastAnotherOrganisationsManualMatch(): void
    {
        $firstEvent = $this->eventId;
        $first = $this->addWithSharedNumber('Ada Okafor');
        $second = $this->addWithSharedNumber('Obi Okafor');
        $this->delivery($first, 'sms', 'SM-first', '13:00');
        $this->text(self::NUMBER, 'Where do we park?', 'SM-question');
        $shared = $this->senders($first)[0] ?? self::fail('no shared sender');
        $this->as($this->owner, 'PUT', $this->conversations() . '/guest:' . $first . '/senders/' . Type\string()->coerce($shared['senderId']), ['guestId' => $second]);
        self::assertSame(204, $this->statusCode());

        $this->openEventInAnotherOrganisation();
        $guest = $this->addWithSharedNumber('Bisi Musa');
        $this->addWithSharedNumber('Femi Musa');
        $this->delivery($guest, 'sms', 'SM-second', '13:05', report: 'delivered');
        $this->text(self::NUMBER, 'Can I bring my sister?', 'SM-reply');

        self::assertSame(['Can I bring my sister?'], Vec\map($this->items($guest), static fn (array $item): mixed => $item['text']));
        self::assertSame(2, ($this->senders($guest)[0] ?? self::fail('no shared sender'))['sharedBy']);
        self::assertSame(1, (int) self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM inbound_messages WHERE event_id = :event', ['event' => $firstEvent]));
    }

    #[Test]
    public function aTextIgnoresLaterFailedBouncedAndWhatsAppSends(): void
    {
        $event = $this->eventId;
        $guest = $this->addWithSharedNumber('Ada Okafor');
        $this->delivery($guest, 'sms', 'SM-sent', '13:00');
        $this->openEventInAnotherOrganisation();
        $other = $this->addWithSharedNumber('Bisi Musa');
        $this->delivery($other, 'sms', 'SM-failed', '13:05', status: 'failed');
        $this->delivery($other, 'sms', 'SM-bounced', '13:10', report: 'bounced');
        $this->delivery($other, 'whatsapp', 'wamid.read', '13:15', report: 'read');
        $this->text(self::NUMBER, 'What time does it start?', 'SM-reply');

        $this->assertPhoneRoute('sms:SM-reply', $event, $guest, 1);
    }

    #[Test]
    public function aWhatsAppQuotePicksItsEventBeforeTheLatestSend(): void
    {
        $event = $this->eventId;
        $quotedGuest = $this->addWithSharedNumber('Ada Okafor');
        $this->delivery($quotedGuest, 'whatsapp', 'wamid.quoted', '13:00');
        $this->openEventInAnotherOrganisation();
        $recentGuest = $this->addWithSharedNumber('Bisi Musa');
        $this->delivery($recentGuest, 'whatsapp', 'wamid.recent', '13:15', report: 'read');

        $this->whatsApp('wamid.reply', 'wamid.quoted');
        $this->whatsApp('wamid.unknown-quote', 'wamid.unknown');

        $this->assertPhoneRoute('whatsapp:wamid.reply', $event, $quotedGuest, 1);
        $this->assertPhoneRoute('whatsapp:wamid.unknown-quote', $this->eventId, $recentGuest, 1);
    }

    #[Test]
    public function anAmbiguousTextIsDroppedAndItsStopStillTakesEffect(): void
    {
        $this->addWithSharedNumber('Ada Okafor');
        $firstOrganisation = $this->organisation->getId();
        $this->openEventInAnotherOrganisation();
        $this->addWithSharedNumber('Bisi Musa');

        $this->text(self::NUMBER, 'Is parking available?', 'SM-ambiguous');
        $this->text(self::NUMBER, 'STOP', 'SM-stop');

        self::assertSame(0, $this->inboundCount());
        $suppressions = self::service(GuestSuppressions::class);
        self::assertNotEmpty($suppressions->among($firstOrganisation, GuestChannel::Texts, [self::NUMBER]));
        self::assertNotEmpty($suppressions->among($this->organisation->getId(), GuestChannel::Texts, [self::NUMBER]));
    }

    #[Test]
    public function aNumberSharedWithinOneOrganisationFallsBackToItsNewestGuest(): void
    {
        $this->addWithSharedNumber('Ada Okafor');
        self::mockTime(new DateTimeImmutable('2026-11-21T13:30:00+00:00'));
        $this->eventId = $this->live('Another wedding');
        $guest = $this->addWithSharedNumber('Bisi Musa');

        $this->text(self::NUMBER, 'Is parking available?', 'SM-newest');

        $this->assertPhoneRoute('sms:SM-newest', $this->eventId, $guest, 1);
    }

    #[Test]
    public function aStopKeywordNeverMakesAConversationWait(): void
    {
        $ada = $this->add('Ada Okafor', null);
        $this->changeMobile($ada, self::NUMBER);

        $this->text(self::NUMBER, 'STOP', 'SM3');

        self::assertSame('done', $this->row($this->as($this->owner, 'GET', $this->conversations()), 'guest:' . $ada)['section']);
    }

    #[Test]
    public function stoppingTextsDoesNotChangeWhereAnEmailQuestionIsAnswered(): void
    {
        $ada = $this->add('Ada Okafor', 'ada@example.test');
        $this->changeMobile($ada, self::NUMBER);
        $this->mail('ada@example.test', 'Where do we park?');
        self::mockTime(new DateTimeImmutable('2026-11-21T13:30:00+00:00'));
        $this->text(self::NUMBER, 'STOP', 'SM4');

        $key = 'guest:' . $ada;
        self::assertSame(['message', 'stopped'], Vec\map($this->items($ada), static fn (array $item): mixed => $item['kind']));
        self::assertSame('needsYou', $this->row($this->as($this->owner, 'GET', $this->conversations()), $key)['section']);
        $check = $this->as($this->owner, 'POST', $this->conversations() . '/' . $key . '/answer/check', []);
        self::assertSame(['email'], $check['channels']);
    }

    #[Test]
    public function markAsDoneSettlesAConversationUntilTheGuestWritesAgain(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($emeka, self::NUMBER);
        $this->mail('emeka@example.test', 'Hello', 'm-1');
        $key = 'guest:' . $emeka;

        $this->as($this->owner, 'PUT', $this->conversations() . '/' . $key . '/done');
        self::assertSame(204, $this->statusCode());
        $row = $this->row($this->as($this->owner, 'GET', $this->conversations()), $key);
        self::assertSame('done', $row['section']);
        self::assertSame('Person', Type\shape(['by' => Type\string()], true)->coerce($row['done'])['by']);
        self::assertSame($row['done'], $this->as($this->owner, 'GET', $this->conversations() . '/' . $key)['done']);

        $this->as($this->owner, 'DELETE', $this->conversations() . '/' . $key . '/done');
        self::assertSame('needsYou', $this->row($this->as($this->owner, 'GET', $this->conversations()), $key)['section']);

        $this->as($this->owner, 'PUT', $this->conversations() . '/' . $key . '/done');
        self::mockTime(new DateTimeImmutable('2026-11-21T13:45:00+00:00'));
        $this->text(self::NUMBER, 'STOP', 'SM-done');
        $row = $this->row($this->as($this->owner, 'GET', $this->conversations()), $key);
        self::assertSame('done', $row['section']);
        self::assertNotNull($row['done']);
        self::assertSame($row['done'], $this->as($this->owner, 'GET', $this->conversations() . '/' . $key)['done']);

        self::mockTime(new DateTimeImmutable('2026-11-21T14:00:00+00:00'));
        $this->mail('emeka@example.test', 'One more thing', 'm-2');
        self::assertSame('needsYou', $this->row($this->as($this->owner, 'GET', $this->conversations()), $key)['section']);
        self::assertNull($this->as($this->owner, 'GET', $this->conversations() . '/' . $key)['done']);
    }

    #[Test]
    public function clearingAManualMarkKeepsAnAnsweredConversationDoneUntilTheGuestWritesAgain(): void
    {
        $guest = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->mail('emeka@example.test', 'Can I bring my sister?', 'm-1');
        $key = 'guest:' . $guest;
        $conversations = $this->conversations();
        $detail = $conversations . '/' . $key;
        $done = $detail . '/done';
        self::assertSame('markDone', $this->as($this->owner, 'GET', $detail)['triage']);

        $this->as($this->owner, 'PUT', $done);
        self::assertSame(204, $this->statusCode());
        self::assertSame('markWaiting', $this->as($this->owner, 'GET', $detail)['triage']);
        self::mockTime(new DateTimeImmutable('2026-11-21T13:45:00+00:00'));
        $this->answer($guest);
        $row = $this->row($this->as($this->owner, 'GET', $conversations), $key);
        self::assertSame('done', $row['section']);
        self::assertNull($row['done']);
        $conversation = $this->as($this->owner, 'GET', $detail);
        self::assertNull($conversation['done']);
        self::assertNull($conversation['triage']);

        $this->as($this->owner, 'DELETE', $done);
        self::assertSame(204, $this->statusCode());
        $row = $this->row($this->as($this->owner, 'GET', $conversations), $key);
        self::assertSame('done', $row['section']);
        self::assertNull($row['done']);
        self::assertNull($this->as($this->owner, 'GET', $detail)['triage']);

        self::mockTime(new DateTimeImmutable('2026-11-21T14:00:00+00:00'));
        $this->mail('emeka@example.test', 'One more thing', 'm-2');
        $row = $this->row($this->as($this->owner, 'GET', $conversations), $key);
        self::assertSame('needsYou', $row['section']);
        self::assertSame('markDone', $this->as($this->owner, 'GET', $detail)['triage']);
        self::assertNull($row['done']);
    }

    #[Test]
    public function anUnmatchedSenderCanBeMarkedDoneAndWaiting(): void
    {
        $this->mail('unknown@example.test', 'Is there parking?', 'first-question');
        $list = $this->as($this->owner, 'GET', $this->conversations());
        $sender = $this->rows($list)[0] ?? self::fail('no sender');
        $key = Type\string()->coerce($sender['key']);
        $path = $this->conversations() . '/' . $key . '/done';
        self::assertSame(['sender', 'needsYou', 1], [$sender['kind'], $sender['section'], $list['notMatched']]);

        $this->as($this->owner, 'PUT', $path);
        self::assertSame(204, $this->statusCode());
        $list = $this->as($this->owner, 'GET', $this->conversations());
        self::assertSame(['done', 0], [$this->row($list, $key)['section'], $list['notMatched']]);
        self::assertSame($this->row($list, $key)['done'], $this->as($this->owner, 'GET', $this->conversations() . '/' . $key)['done']);

        self::mockTime(new DateTimeImmutable('2026-11-21T14:00:00+00:00'));
        $this->mail('unknown@example.test', 'Found it. Is the car park free?', 'next-question');
        $list = $this->as($this->owner, 'GET', $this->conversations());
        self::assertSame(['needsYou', 1], [$this->row($list, $key)['section'], $list['notMatched']]);
        self::assertNull($this->as($this->owner, 'GET', $this->conversations() . '/' . $key)['done']);

        $this->as($this->owner, 'PUT', $path);
        self::assertSame(204, $this->statusCode());

        $this->as($this->owner, 'DELETE', $path);
        self::assertSame(204, $this->statusCode());
        $list = $this->as($this->owner, 'GET', $this->conversations());
        self::assertSame(['needsYou', 1], [$this->row($list, $key)['section'], $list['notMatched']]);
    }

    #[Test]
    public function aMessageToManyCanBeMarkedDoneAndWaitingWithoutChangingTheNavCount(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', null);
        $viewer = $this->member('viewer@ire.events', EventRole::CanView, 'Kofi Mensah');
        $sent = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/messages', [
            'audience' => 'all',
            'message' => 'Dinner starts at seven.',
            'channels' => ['email'],
        ]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $id = Type\string()->coerce($sent['id']);
        $key = 'message:' . $id;
        $path = $this->conversations() . '/' . $key . '/done';
        $this->work();

        $delivery = Type\string()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT id FROM notification_deliveries WHERE source_id = :id AND address = :address',
            ['id' => $id, 'address' => 'emeka@example.test'],
        ));
        self::reportMail(MailEventKind::Delivered, $delivery, 'emeka@example.test');

        $list = $this->as($this->owner, 'GET', $this->conversations());
        $row = $this->row($list, $key);
        self::assertSame(['needsYou', 'notReached', 1, 0, 0], [$row['section'], $row['tag'], $row['notReached'], $list['waiting'], $list['notMatched']]);

        $this->as($this->owner, 'PUT', $path);
        self::assertSame(204, $this->statusCode());

        foreach (['PUT', 'DELETE'] as $method) {
            $this->as($viewer, $method, $path);
            self::assertSame(403, $this->statusCode(), $method . ' ' . $path);
        }

        $list = $this->as($viewer, 'GET', $this->conversations());
        self::assertSame(200, $this->statusCode(), Json\encode($list));
        $row = $this->row($list, $key);
        self::assertSame(['done', null, null], [$row['section'], $row['tag'], $row['notReached']]);
        self::assertSame(['by' => 'Person', 'at' => '2026-11-21T13:20:00+00:00'], $row['done']);

        $this->as($this->owner, 'DELETE', $path);
        self::assertSame(204, $this->statusCode());
        $row = $this->row($this->as($this->owner, 'GET', $this->conversations()), $key);
        self::assertSame(['needsYou', 'notReached', 1, null], [$row['section'], $row['tag'], $row['notReached'], $row['done']]);
    }

    #[Test]
    public function anAnswerGoesOnTheGuestsPageWithANoticeByTheirChannel(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->mail('emeka@example.test', 'Can I bring my sister?');

        $check = $this->as($this->owner, 'POST', $this->conversations() . '/guest:' . $emeka . '/answer/check', []);
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame(['email'], $check['channels']);
        self::assertSame(1, $check['toldByEmail']);
        self::assertSame(0, Type\shape(['used' => Type\int()], true)->coerce($check['credits'])['used']);

        $sent = $this->as($this->owner, 'POST', $this->conversations() . '/guest:' . $emeka . '/answer', ['message' => 'Of course, bring her along.'], 'answer-1');
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->work();

        $notices = Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $one): bool => NotificationAudienceKind::Guest === $one['recipient']->kind);
        self::assertCount(1, $notices);
        $notice = (Vec\values($notices)[0] ?? self::fail('no notice'))['notification'];
        self::assertStringNotContainsString('bring her along', $notice->subject . $notice->body);

        $items = $this->items($emeka);
        self::assertSame(['theirs', 'answer'], Vec\map($items, static fn (array $item): mixed => $item['type']));
        self::assertSame('Person', $items[1]['sentBy']);
        self::assertSame('done', $this->row($this->as($this->owner, 'GET', $this->conversations()), 'guest:' . $emeka)['section']);
        self::assertSame([], $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/messages')['messages']);
    }

    #[Test]
    public function anAnswerForAGuestWithNoChannelCreatesNoNotice(): void
    {
        $marta = $this->add('Marta Silva', null);
        $path = $this->conversations() . '/guest:' . $marta . '/answer';
        $check = $this->as($this->owner, 'POST', $path . '/check', []);
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame([], $check['channels']);

        $sent = $this->as($this->owner, 'POST', $path, ['message' => 'Of course, bring her along.'], 'answer-page');
        self::assertSame(202, $this->statusCode(), Json\encode($sent));

        $answer = $this->items($marta)[0] ?? self::fail('no answer on the page');
        self::assertSame('Of course, bring her along.', $answer['text']);
        self::assertSame([], $answer['deliveries']);
    }

    #[Test]
    public function aPageQuestionUsesOnlyChannelsThatReachedTheGuestWithAnInvitation(): void
    {
        $guest = $this->add('Marta Silva', 'marta@example.test');
        self::service(InboundRecorder::class)->record(
            new InboundMatch($this->eventId, $guest, 1),
            InboundChannel::Page,
            InboundKind::Message,
            $guest,
            'Can I bring my sister?',
        );

        $check = $this->as($this->owner, 'POST', $this->conversations() . '/guest:' . $guest . '/answer/check', []);
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame([], $check['channels']);
    }

    #[Test]
    public function aWhatsAppSessionThatClosesAfterTheCheckRefusesSendBeforeWritingTheAnswer(): void
    {
        $guest = $this->add('Marta Silva', null);
        $this->changeMobile($guest, self::NUMBER);
        self::service(InboundRecorder::class)->record(
            new InboundMatch($this->eventId, $guest, 1),
            InboundChannel::WhatsApp,
            InboundKind::Message,
            self::NUMBER,
            'Can I bring my sister?',
        );

        $path = $this->conversations() . '/guest:' . $guest . '/answer';
        $check = $this->as($this->owner, 'POST', $path . '/check', []);
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertTrue($check['whatsAppSessionOpen']);
        self::assertSame(1, $check['toldByWhatsApp']);

        self::mockTime(new DateTimeImmutable('2026-11-22T13:21:00+00:00'));
        $rejected = $this->as($this->owner, 'POST', $path, ['message' => 'Of course.', 'whatsAppSessionOpen' => true], 'answer-window');
        self::assertSame(409, $this->statusCode(), Json\encode($rejected));
        self::assertCount(1, $this->items($guest));

        $check = $this->as($this->owner, 'POST', $path . '/check', []);
        self::assertFalse($check['whatsAppSessionOpen']);
        self::assertSame(0, $check['toldByWhatsApp']);
        self::assertSame('no_whatsapp_consent', $check['cantBeToldByWhatsApp'][0]['reason']);
    }

    #[Test]
    public function aWhatsAppSessionSendsOnlyTheNoticeAndChargesUtilityCreditsEvenWhenMetaReportsItFree(): void
    {
        $guest = $this->addWithSharedNumber('Kemi Bello');
        $this->whatsApp('wamid.question');
        $this->setCredits(100);
        $check = $this->answerCheck($guest);
        self::assertTrue($check['whatsAppSessionOpen']);
        self::assertSame(['used' => 2, 'after' => 98], $check['credits']);

        $this->answer($guest, ['whatsAppSessionOpen' => true, 'rates' => $check['rates']]);
        $this->work();

        $sender = self::service(RecordingWhatsAppSender::class);
        self::assertCount(1, $sender->sessionTexts);
        self::assertSame([], $sender->templates);
        $sent = $sender->sessionTexts[0];
        self::assertSame(self::NUMBER, $sent['to']);
        self::assertStringContainsString("Amara & Tobi's wedding", $sent['text']);
        self::assertStringContainsString($this->guest($guest)->getLinkToken() ?? self::fail('no guest link'), $sent['text']);
        self::assertStringNotContainsString('Of course.', $sent['text']);
        self::assertSame([100, 2], $this->creditFigures());

        $this->whatsAppWebhook(['statuses' => [[
            'id' => $sent['id'],
            'status' => 'delivered',
            'recipient_id' => Str\trim_left(self::NUMBER, '+'),
            'pricing' => ['billable' => false, 'pricing_model' => 'PMP', 'category' => 'service'],
        ]]]);
        self::assertSame('delivered', $this->answerDeliveries($guest)[0]['state']);
        self::assertSame([98, 0], $this->creditFigures());
    }

    #[Test]
    public function aReplyAfterTheWhatsAppWindowSendsTheTemplate(): void
    {
        $guest = $this->addWithSharedNumber('Kemi Bello');
        $this->agreeToWhatsApp($guest);
        $this->whatsApp('wamid.question');
        $this->setCredits(100);
        self::mockTime(new DateTimeImmutable('2026-11-22T13:21:00+00:00'));
        self::assertFalse($this->answerCheck($guest)['whatsAppSessionOpen']);

        $this->answer($guest);
        $this->work();

        $this->assertWhatsAppTemplate($guest);
    }

    #[Test]
    #[TestWith([true], 'template approved')]
    #[TestWith([false], 'template unavailable in English')]
    public function aHeldWhatsAppNoticeChecksTheWindowAgainWhenCreditsArrive(bool $approved): void
    {
        $guest = $this->addWithSharedNumber('Kemi Bello');
        $this->agreeToWhatsApp($guest);
        $this->whatsApp('wamid.question');
        $this->setCredits(0);
        $check = $this->answerCheck($guest);
        self::assertTrue($check['whatsAppSessionOpen']);
        self::assertSame(1, $check['whatsAppHeld']);

        $this->answer($guest, ['whatsAppSessionOpen' => true]);
        $this->work();
        $sender = self::service(RecordingWhatsAppSender::class);
        self::assertSame([], $sender->sessionTexts);
        self::assertSame([], $sender->templates);

        self::mockTime(new DateTimeImmutable('2026-11-22T13:21:00+00:00'));
        if (!$approved) {
            $sender->approved['soirely_host_message'] = [];
        }
        $this->setCredits(100);
        $this->work();

        if ($approved) {
            $this->assertWhatsAppTemplate($guest);
            self::assertSame([100, 2], $this->creditFigures());
        } else {
            self::assertSame([], $sender->sessionTexts);
            self::assertSame([], $sender->templates);
            $this->assertNoticeRefused($guest, 'whatsapp', 'whatsapp_notice_unavailable');
            self::assertSame([100, 0], $this->creditFigures());
        }
    }

    #[Test]
    public function aGuestWhoStopsWhatsAppWhileTheNoticeWaitsDoesNotReceiveItInsideTheSession(): void
    {
        $guest = $this->addWithSharedNumber('Kemi Bello');
        $this->setCredits(0);
        $this->whatsApp('wamid.question');
        $this->answer($guest, ['whatsAppSessionOpen' => true]);
        self::assertSame('credits', $this->answerDeliveries($guest)[0]['held']);
        $this->work();

        $this->whatsApp('wamid.stop', body: 'STOP');
        $this->setCredits(100);
        self::mockTime(new DateTimeImmutable('2026-11-21T13:22:00+00:00'));
        $this->work();

        $sender = self::service(RecordingWhatsAppSender::class);
        self::assertSame([], $sender->sessionTexts);
        self::assertSame([], $sender->templates);
        $this->assertNoticeRefused($guest, 'whatsapp', 'opted_out');
        self::assertSame([100, 0], $this->creditFigures());
    }

    #[Test]
    #[TestWith(['sms', 'textsWaiting'], 'SMS')]
    #[TestWith(['whatsapp', 'whatsAppWaiting'], 'WhatsApp')]
    public function aReplyDuringQuietHoursWaitsUntilNineInTheGuestsTime(string $channel, string $waiting): void
    {
        $guest = $this->addWithSharedNumber('Kemi Bello');
        $this->setCredits(1000);
        self::mockTime(new DateTimeImmutable('2026-11-21T21:00:00+00:00'));
        $this->phoneQuestion($channel);
        self::assertSame(1, $this->answerCheck($guest)[$waiting]);

        $this->answer($guest);
        $this->work();

        $delivery = $this->answerDeliveries($guest)[0];
        self::assertSame([$channel, 'queued', true], [$delivery['channel'], $delivery['state'], $delivery['waitsForMorning']]);
        $next = self::service(Connection::class)->fetchOne(
            'SELECT next_attempt_at FROM notification_deliveries WHERE event_id = ? AND recipient_id = ? AND channel = ?',
            [$this->eventId, $guest, $channel],
        );
        self::assertSame('2026-11-22 08:00:00', $next);

        self::mockTime(new DateTimeImmutable('2026-11-22T08:00:00+00:00'));
        $this->work();
        self::assertSame('sent', $this->answerDeliveries($guest)[0]['state']);
    }

    #[Test]
    #[TestWith(['sms', 'textsHeld'], 'SMS')]
    #[TestWith(['whatsapp', 'whatsAppHeld'], 'WhatsApp')]
    public function aNoticeHeldForCreditsCanUseEmailButTheAnswerIsStoredImmediately(string $channel, string $held): void
    {
        $guest = $this->add('Kemi Bello', 'kemi@example.test');
        $this->changeMobile($guest, self::NUMBER);
        $this->phoneQuestion($channel);
        $this->setCredits(0);
        self::assertSame(1, $this->answerCheck($guest)[$held]);
        self::assertSame(1, $this->answerCheck($guest, ['email'])['toldByEmail']);

        $this->answer($guest);

        $delivery = $this->answerDeliveries($guest)[0];
        self::assertSame([$channel, 'queued', 'credits'], [$delivery['channel'], $delivery['state'], $delivery['held']]);
    }

    #[Test]
    #[TestWith(['Adaeze Obi', 1], 'demo hosts')]
    #[TestWith(['Adaeze Obi-Chukwuemeka', 2], 'longer hosts')]
    public function aReplyTextIsPricedOnItsNoticeParts(string $host, int $parts): void
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $event->setName("Adaeze & Tunde's wedding");
        $event->setHosts([$host, 'Tunde Bakare']);
        self::em()->flush();
        $guest = $this->addWithSharedNumber('Kemi Bello');
        $this->delivery($guest, 'sms', 'SM-already-texted', '12:00');
        $this->phoneQuestion('sms');
        $this->setCredits(1000);

        $check = $this->answerCheck($guest);
        self::assertSame(['parts' => $parts, 'unicode' => false], $check['smsNotice']);
        self::assertSame(['used' => 62 * $parts, 'after' => 1000 - 62 * $parts], $check['credits']);
        $this->answer($guest, ['rates' => $check['rates']]);
        $this->work();

        self::assertCount(1, self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame([1000 - 62 * $parts, 0], $this->creditFigures());
    }

    #[Test]
    public function theFirstReplyTextGoesToTheNumberThatWroteAndCarriesTheOptOutLine(): void
    {
        $number = '+447700900123';
        $guest = $this->add('Kemi Bello', null);
        $this->changeMobile($guest, $number);
        $this->text($number, 'Is there parking?', 'SM-from-old-number');
        $this->changeMobile($guest, self::NUMBER);
        $this->setCredits(1000);

        $this->answer($guest);
        $this->work();

        $texts = self::service(RecordingTextMessageSender::class)->sent;
        self::assertCount(1, $texts);
        self::assertSame($number, $texts[0]['to']);
        self::assertStringStartsWith('Funmi Adeyemi: a new message', $texts[0]['body']);
        self::assertStringEndsWith('Reply STOP to opt out.', $texts[0]['body']);
        self::assertStringNotContainsString('Of course.', $texts[0]['body']);
    }

    #[Test]
    #[TestWith(['email', 'bouncing'], 'email bounce')]
    #[TestWith(['email', 'complained'], 'email complaint')]
    #[TestWith(['email', 'unsubscribed'], 'email unsubscribe')]
    #[TestWith(['sms', 'opted_out'], 'SMS STOP')]
    #[TestWith(['whatsapp', 'opted_out'], 'WhatsApp STOP inside the session')]
    #[TestWith(['whatsapp', 'no_whatsapp_consent'], 'WhatsApp session expired without consent')]
    #[TestWith(['whatsapp', 'whatsapp_notice_unavailable'], 'WhatsApp template unavailable')]
    public function theCheckOffersAUsableAlternativeAndSendRecordsWhyTheChosenChannelCouldNotGo(string $channel, string $reason): void
    {
        $address = 'kemi@example.test';
        $guest = $this->add('Kemi Bello', $address);
        $this->changeMobile($guest, self::NUMBER);
        $this->setCredits(1000);
        if ('email' === $channel) {
            $this->mail($address, 'Is there parking?');
            if ('bouncing' === $reason) {
                self::service(Connection::class)->executeStatement('UPDATE guests SET email_bouncing_at = NOW() WHERE id = ?', [$guest]);
            } else {
                self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Email, $address, GuestSuppressionReason::from($reason));
            }
        } else {
            $this->phoneQuestion($channel);
            if ('opted_out' === $reason) {
                if ('sms' === $channel) {
                    self::mockTime(new DateTimeImmutable('2026-11-21T13:30:00+00:00'));
                    $this->text(self::NUMBER, 'STOP', 'SM-stop');
                } else {
                    $this->whatsApp('wamid.stop', body: 'STOP');
                }
            } else {
                self::mockTime(new DateTimeImmutable('2026-11-22T13:21:00+00:00'));
                if ('whatsapp_notice_unavailable' === $reason) {
                    $this->agreeToWhatsApp($guest);
                    self::service(RecordingWhatsAppSender::class)->approved['soirely_host_message'] = [];
                }
            }
        }

        $check = $this->answerCheck($guest);
        self::assertSame([$channel], $check['ownChannels']);
        $refused = Type\vec(Type\shape(['reason' => Type\string()], true))->coerce($check['cantBeTold']);
        self::assertSame($reason, $refused[0]['reason']);
        self::assertSame('sms' === $channel ? '2026-11-21T13:30:00+00:00' : null, $check['smsStopAt']);
        if ('whatsapp' === $channel && 'opted_out' === $reason) {
            self::assertTrue($check['whatsAppSessionOpen']);
        }
        $other = 'email' === $channel ? $this->answerCheck($guest, ['sms']) : $this->answerCheck($guest, ['email']);
        self::assertSame(1, $other['email' === $channel ? 'toldByTexts' : 'toldByEmail']);
        self::assertSame(0, $other['peopleWaiting']);
        self::assertNull($other['smsStopAt']);

        $this->answer($guest);
        $this->work();
        $this->assertNoticeRefused($guest, $channel, $reason);
    }

    #[Test]
    public function aReplyWithNoUsableAlternativeStillRecordsItsAnswerAndRefusedNotice(): void
    {
        $guest = $this->addWithSharedNumber('Kemi Bello');
        $this->phoneQuestion('sms');
        $this->text(self::NUMBER, 'STOP', 'SM-stop');
        $other = $this->answerCheck($guest, ['email', 'whatsapp']);
        self::assertSame([0, 0], [$other['toldByEmail'], $other['toldByWhatsApp']]);

        $this->answer($guest);

        $this->assertNoticeRefused($guest, 'sms', 'opted_out');
    }

    #[Test]
    public function choosingAnAlternateChannelRecordsOnlyThatNotice(): void
    {
        $guest = $this->add('Kemi Bello', 'kemi@example.test');
        $this->changeMobile($guest, self::NUMBER);
        $this->phoneQuestion('sms');
        $this->text(self::NUMBER, 'STOP', 'SM-stop');

        $this->answer($guest, ['channels' => ['email']]);
        $this->work();

        $notices = $this->answerDeliveries($guest);
        self::assertCount(1, $notices);
        self::assertSame(['email', 'sent'], [$notices[0]['channel'], $notices[0]['state']]);
    }

    #[Test]
    #[TestWith([true], 'draft')]
    #[TestWith([false], 'ended 31 days ago')]
    public function anAnswerIsRefusedAndMarkAsDoneStillWorksWhenTheEventCannotSend(bool $draft): void
    {
        if ($draft) {
            $this->eventId = $this->draft('Draft party');
        } else {
            $ended = new DateTimeImmutable('2026-11-21T13:20:00+00:00')->modify('-31 days');
            self::service(Connection::class)->executeStatement(
                "UPDATE events SET status = 'ended', starts_at = :start, ends_at = :end, ended_at = :end WHERE id = :id",
                ['start' => $ended->modify('-5 hours')->format('Y-m-d H:i:s'), 'end' => $ended->format('Y-m-d H:i:s'), 'id' => $this->eventId],
            );
        }

        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->mail('emeka@example.test', 'Hello');

        $this->as($this->owner, 'POST', $this->conversations() . '/guest:' . $emeka . '/answer', ['message' => 'Hi'], 'answer-closed-event');
        self::assertSame(409, $this->statusCode(), Json\encode($this->last()));
        self::assertSame(['theirs'], Vec\map($this->items($emeka), static fn (array $item): mixed => $item['type']));
        $this->work();
        self::assertSame([], Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $one): bool => NotificationAudienceKind::Guest === $one['recipient']->kind));

        $this->as($this->owner, 'PUT', $this->conversations() . '/guest:' . $emeka . '/done');
        self::assertSame(204, $this->statusCode());
    }

    #[Test]
    public function aMemberWhoCanOnlyReadIsRefusedEachActionAndSeesNoAddress(): void
    {
        $kemi = $this->add('Kemi Bello', 'kemi@example.test');
        $this->changeMobile($kemi, '+447700900412');
        $this->mail('kemi@example.test', 'Hello');
        $this->mail('stranger@example.test', 'Who are you?');
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);

        $path = $this->conversations() . '/guest:' . $kemi;
        $ownerDetail = $this->as($this->owner, 'GET', $path);
        self::assertSame(200, $this->statusCode());
        self::assertSame('kemi@example.test', $ownerDetail['address']);

        $viewerDetail = $this->as($viewer, 'GET', $path);
        self::assertSame(200, $this->statusCode());
        self::assertArrayNotHasKey('address', $viewerDetail);

        $list = $this->as($viewer, 'GET', $this->conversations());
        self::assertSame(200, $this->statusCode(), Json\encode($list));
        self::assertSame([], Vec\filter($this->rows($list), static fn (array $row): bool => isset($row['address'])));
        $sender = Vec\values(Vec\filter($this->rows($list), static fn (array $row): bool => 'sender' === $row['kind']))[0] ?? self::fail('no sender');

        foreach ([
            ['PUT', $this->conversations() . '/guest:' . $kemi . '/done', null],
            ['DELETE', $this->conversations() . '/guest:' . $kemi . '/done', null],
            ['PUT', $this->conversations() . '/' . $sender['key'] . '/guest', ['guestId' => $kemi]],
            ['POST', $this->conversations() . '/guest:' . $kemi . '/answer/check', []],
            ['POST', $this->conversations() . '/guest:' . $kemi . '/answer', ['message' => 'Hi']],
        ] as [$method, $path, $body]) {
            $this->as($viewer, $method, $path, $body, 'viewer-key');
            self::assertSame(403, $this->statusCode(), $method . ' ' . $path);
        }
    }

    #[Test]
    #[TestWith(['en', 'This email cannot take replies.'])]
    #[TestWith(['es', 'Este correo no admite respuestas.'])]
    #[TestWith(['fr', 'Cet e-mail ne peut pas recevoir de réponse.'])]
    #[TestWith(['pt', 'Este e-mail não aceita respostas.'])]
    public function guestEmailsReplyToTheEventsAddress(string $locale, string $removedSentence): void
    {
        $address = 'emeka@example.test';
        $guest = $this->add('Emeka Nwosu', $address);
        $record = self::em()->find(Guest::class, $guest) ?? self::fail('no guest');
        $record->setLanguage($locale);
        self::em()->flush();
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/messages', ['audience' => 'all', 'message' => 'Dinner starts at seven.'], 'to-all');
        self::assertSame(202, $this->statusCode(), Json\encode($this->last()));
        $this->work();

        $sent = Vec\values(Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $one): bool => NotificationAudienceKind::Guest === $one['recipient']->kind))[0] ?? self::fail('nothing sent');
        $notice = $sent['notification'];
        self::assertSame($locale, $sent['recipient']->locale);
        self::assertStringContainsString(Guest::PAGE_PATH, $notice->body);
        self::assertStringNotContainsString($removedSentence, $notice->body);
        if (null !== $notice->html) {
            self::assertStringNotContainsString($removedSentence, $notice->html);
        }
        self::assertSame($this->replyAddress(), $notice->replyTo);

        $mailbox = Str\after(Str\before($notice->replyTo, '@') ?? '', '+') ?? '';
        self::assertSame(200, $this->mail($address, 'Is there parking?', mailbox: $mailbox));
        self::assertContains('Is there parking?', Vec\map($this->items($guest), static fn (array $item): mixed => $item['text']));
    }

    /** @param array<string, string> $changed what a forger changes after SNS signed it */
    private function mail(string $from, string $text, ?string $id = null, ?string $mailbox = null, ?Email $email = null, string $spam = 'PASS', string $virus = 'PASS', array $changed = []): int
    {
        $to = null === $mailbox ? $this->replyAddress() : 'reply+' . $mailbox . '@reply.example.test';
        $email = ($email ?? new Email()->text($text . "\n\nOn Friday, Soirely wrote:\n> the hosts' message"))->from($from)->to($to)->subject('Re: The wedding');
        $notice = SesReceipt::of($email->toString(), $to, $id ?? \hash('xxh128', $from . $text), $spam, $virus);
        $this->client->request('POST', '/api/webhooks/mail/inbound', server: ['CONTENT_TYPE' => 'text/plain; charset=UTF-8'], content: SnsPost::notification($notice, SnsPost::INBOUND, $changed));

        return $this->statusCode();
    }

    private function text(string $from, string $body, string $sid): void
    {
        $fields = ['From' => $from, 'To' => '+447700900999', 'Body' => $body, 'MessageSid' => $sid];
        $signature = self::service(TwilioSignature::class);
        $this->client->request(Request::METHOD_POST, self::SMS_PATH, $fields, [], ['HTTP_X_TWILIO_SIGNATURE' => $signature->of($signature->url(self::SMS_PATH), $fields, TextPayer::Organisation)]);
        self::assertSame(200, $this->statusCode());
    }

    private function whatsApp(string $id, ?string $quote = null, string $body = 'Is parking available?'): void
    {
        $message = [
            'from' => Str\trim_left(self::NUMBER, '+'),
            'id' => $id,
            'type' => 'text',
            'text' => ['body' => $body],
            ...null === $quote ? [] : ['context' => ['id' => $quote]],
        ];
        $this->whatsAppWebhook(['messages' => [$message]]);
    }

    /** @param array<string, mixed> $value */
    private function whatsAppWebhook(array $value): void
    {
        $payload = Json\encode(['entry' => [['changes' => [['value' => $value]]]]]);
        $this->client->request('POST', '/api/webhooks/whatsapp', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => 'sha256=' . \hash_hmac('sha256', $payload, 'development-app-secret'),
        ], content: $payload);
        self::assertSame(200, $this->statusCode());
    }

    private function assertPhoneRoute(string $id, string $event, string $guest, int $sharedBy): void
    {
        $stored = self::service(Connection::class)->fetchNumeric(
            'SELECT event_id, guest_id, shared_by FROM inbound_messages WHERE provider_id = :id',
            ['id' => $id],
        );
        self::assertSame([$event, $guest, $sharedBy], $stored);
    }

    private function delivery(string $guest, string $channel, string $id, string $time, string $status = 'sent', ?string $report = null): void
    {
        self::service(Connection::class)->executeStatement(<<<'SQL'
            WITH scheduled AS (
                INSERT INTO scheduled_notifications
                    (id, event_id, type, cancellation_key, source_id, trigger, due_at, audience, payload, priority, status, created_at)
                VALUES (gen_random_uuid(), :event, :type, :id, :id, '{}', :time, '{}', '{}', 0, 'fanned_out', :time)
                RETURNING id
            )
            INSERT INTO notification_deliveries
                (id, scheduled_notification_id, event_id, type, source_id, recipient_kind, recipient_id, channel, priority,
                 status, due_at, next_attempt_at, created_at, finished_at, address, provider_message_id, provider_report)
            SELECT gen_random_uuid(), scheduled.id, :event, :type, :id, 'guest', :guest, :channel, 0,
                   :status, :time, :time, :time, :time, :number, :id, :report
              FROM scheduled
            SQL, [
            'event' => $this->eventId,
            'type' => GuestMessageNotice::NAME,
            'guest' => $guest,
            'channel' => $channel,
            'id' => $id,
            'time' => '2026-11-21 ' . $time . ':00',
            'status' => $status,
            'number' => self::NUMBER,
            'report' => $report,
        ]);
    }

    private function openEventInAnotherOrganisation(): void
    {
        $this->owner = $this->account('owner@another-events.test');
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Another Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->live('Another wedding');
    }

    private function addWithSharedNumber(string $name): string
    {
        $guest = $this->add($name, null);
        $this->changeMobile($guest, self::NUMBER);

        return $guest;
    }

    private function replyAddress(): string
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');

        return self::service(EventReplyAddresses::class)->addressOf($event) ?? self::fail('no reply domain');
    }

    /** @return list<array<string, mixed>> */
    private function senders(string $guestId): array
    {
        $conversation = $this->as($this->owner, 'GET', $this->conversations() . '/guest:' . $guestId);

        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($conversation['senders']);
    }

    /** @return list<array<string, mixed>> */
    private function items(string $guestId): array
    {
        $conversation = $this->as($this->owner, 'GET', $this->conversations() . '/guest:' . $guestId);
        self::assertSame(200, $this->statusCode(), Json\encode($conversation));

        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($conversation['items']);
    }

    /** @return list<array<string, mixed>> */
    private function rows(mixed $list): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce(Type\shape(['conversations' => Type\mixed()], true)->coerce($list)['conversations']);
    }

    /** @return array<string, mixed> */
    private function row(mixed $list, string $key): array
    {
        return Dict\reindex($this->rows($list), static fn (array $row): string => Type\string()->coerce($row['key']))[$key] ?? self::fail('no ' . $key . ' in ' . Json\encode($list));
    }

    private function inboundCount(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM inbound_messages'));
    }

    private function guestEmail(string $guestId): ?string
    {
        self::em()->clear();

        return (self::em()->find(Guest::class, $guestId) ?? self::fail('no guest'))->getEmail();
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }
    }

    /**
     * @param list<string>|null $channels
     *
     * @return array<string, mixed>
     */
    private function answerCheck(string $guest, ?array $channels = null): array
    {
        $check = $this->as($this->owner, 'POST', $this->conversations() . '/guest:' . $guest . '/answer/check', null === $channels ? [] : ['channels' => $channels]);
        self::assertSame(200, $this->statusCode(), Json\encode($check));

        return $check;
    }

    /** @param array<string, mixed> $options */
    private function answer(string $guest, array $options = []): void
    {
        $sent = $this->as($this->owner, 'POST', $this->conversations() . '/guest:' . $guest . '/answer', ['message' => 'Of course.'] + $options, 'answer');
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
    }

    /** @return list<array<string, mixed>> */
    private function answerDeliveries(string $guest): array
    {
        $answer = Vec\filter($this->items($guest), static fn (array $item): bool => 'answer' === $item['type'])[0] ?? self::fail('no answer');
        self::assertSame('Of course.', $answer['text']);

        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($answer['deliveries']);
    }

    private function assertNoticeRefused(string $guest, string $channel, string $reason): void
    {
        $deliveries = $this->answerDeliveries($guest);
        self::assertCount(1, $deliveries);
        $notice = $deliveries[0];
        self::assertSame([$channel, 'not_sent', $reason], [$notice['channel'], $notice['state'], $notice['reason']]);
    }

    private function assertWhatsAppTemplate(string $guest): void
    {
        $sender = self::service(RecordingWhatsAppSender::class);
        self::assertSame([], $sender->sessionTexts);
        self::assertCount(1, $sender->templates);
        $sent = $sender->templates[0];
        self::assertSame(self::NUMBER, $sent['to']);
        self::assertSame('soirely_host_message', $sent['message']->name);
        self::assertSame($this->guest($guest)->getLinkToken(), $sent['message']->button);
        self::assertStringNotContainsString('Of course.', Json\encode($sent['message']->body));
    }

    private function phoneQuestion(string $channel): void
    {
        if ('sms' === $channel) {
            $this->text(self::NUMBER, 'Is there parking?', 'SM-question');
        } else {
            $this->whatsApp('wamid.question');
        }
    }

    private function agreeToWhatsApp(string $guest): void
    {
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        self::service(WhatsAppConsents::class)->byHost($this->guest($guest), $owner, WhatsAppConsentHow::InPerson);
    }

    private function guest(string $id): Guest
    {
        return self::em()->find(Guest::class, $id) ?? self::fail('no guest');
    }

    private function setCredits(int $credits): void
    {
        self::service(Connection::class)->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    /** @return array{int, int} */
    private function creditFigures(): array
    {
        return Type\shape([0 => Type\int(), 1 => Type\int()])->coerce(self::service(Connection::class)->fetchNumeric(
            'SELECT credit_balance, credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    private function sendFromGuestPage(#[SensitiveParameter] string $token, string $body = 'Where should I park?'): int
    {
        $this->client->request('POST', '/api/guest-links/messages', server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode(['token' => $token, 'body' => $body]));

        return $this->statusCode();
    }

    private function pageMessageCount(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT COUNT(*) FROM inbound_messages WHERE event_id = :event AND channel = :channel',
            ['event' => $this->eventId, 'channel' => InboundChannel::Page->value],
        ));
    }

    private function conversations(): string
    {
        return '/api/events/' . $this->eventId . '/conversations';
    }

    private function add(string $name, ?string $email): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    private function changeMobile(string $guestId, string $mobile): void
    {
        self::em()->clear();
        $guest = self::em()->find(Guest::class, $guestId) ?? self::fail('no guest');
        $guest->setMobile($mobile);
        self::em()->flush();
    }

    private function draft(string $name): string
    {
        $body = $this->as($this->owner, 'POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
    }

    private function live(string $name): string
    {
        $id = $this->draft($name);
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as($this->owner, 'POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        return $id;
    }

    private function account(string $address, string $name = 'Person'): User
    {
        $user = self::service(UserRegistrar::class)->register($address, $name, self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, EventRole $on, string $name = 'Person'): User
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
    private function as(User $user, string $method, string $path, ?array $body = null, ?string $key = null): array
    {
        $who = self::em()->find(User::class, $user->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ] + (null === $key ? [] : ['HTTP_IDEMPOTENCY_KEY' => $key]), content: match ($body) {
            null => null,
            [] => '{}',
            default => Json\encode($body),
        });

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $content = $this->client->getResponse()->getContent();

        return '' === $content || false === $content ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($content));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
