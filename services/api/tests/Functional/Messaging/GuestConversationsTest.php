<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\Conversations\EventReplyAddresses;
use App\Domain\Messaging\Conversations\InboundRecorder;
use App\Domain\Messaging\Conversations\Model\InboundMatch;
use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\EventRole;
use App\Enum\GuestChannel;
use App\Enum\InboundChannel;
use App\Enum\InboundKind;
use App\Enum\MembershipStatus;
use App\Enum\NotificationAudienceKind;
use App\Enum\SeededRole;
use App\Enum\TextPayer;
use App\Integrations\Twilio\TwilioSignature;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Dict;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\HttpFoundation\Request;

final class GuestConversationsTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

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
    public function mailWithTheWrongCredentialsIsRefusedAndMailToNoEventIsDropped(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        self::assertSame(401, $this->mail('emeka@example.test', 'Hello', signedIn: false));
        self::assertSame(200, $this->mail('emeka@example.test', 'Hello', mailbox: Str\repeat('a', 32)));
        self::assertSame(0, $this->inboundCount());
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
        $this->mail('emeka@example.test', 'Hello', 'm-1');
        $key = 'guest:' . $emeka;

        $this->as($this->owner, 'PUT', $this->conversations() . '/' . $key . '/done');
        self::assertSame(204, $this->statusCode());
        $row = $this->row($this->as($this->owner, 'GET', $this->conversations()), $key);
        self::assertSame('done', $row['section']);
        self::assertSame('Person', Type\shape(['by' => Type\string()], true)->coerce($row['done'])['by']);

        $this->as($this->owner, 'DELETE', $this->conversations() . '/' . $key . '/done');
        self::assertSame('needsYou', $this->row($this->as($this->owner, 'GET', $this->conversations()), $key)['section']);

        $this->as($this->owner, 'PUT', $this->conversations() . '/' . $key . '/done');
        self::mockTime(new DateTimeImmutable('2026-11-21T14:00:00+00:00'));
        $this->mail('emeka@example.test', 'One more thing', 'm-2');
        self::assertSame('needsYou', $this->row($this->as($this->owner, 'GET', $this->conversations()), $key)['section']);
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
        self::service(MailWebhook::class)->receive([
            'RecordType' => 'Delivery',
            'Recipient' => 'emeka@example.test',
            'Metadata' => ['delivery' => $delivery],
        ]);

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
        $this->mail('kemi@example.test', 'Hello');
        $this->mail('stranger@example.test', 'Who are you?');
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);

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
    public function guestEmailsReplyToTheEventsAddress(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/messages', ['audience' => 'all', 'message' => 'Dinner starts at seven.'], 'to-all');
        self::assertSame(202, $this->statusCode(), Json\encode($this->last()));
        $this->work();

        $sent = Vec\values(Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $one): bool => NotificationAudienceKind::Guest === $one['recipient']->kind))[0] ?? self::fail('nothing sent');
        self::assertSame($this->replyAddress(), $sent['notification']->replyTo);
    }

    private function mail(string $from, string $text, ?string $id = null, ?string $mailbox = null, bool $signedIn = true): int
    {
        [$user, $secret] = Str\split(Type\string()->coerce($_SERVER['MAIL_INBOUND_SECRET'] ?? null), ':', 2);
        $mailbox ??= Str\after(Str\before($this->replyAddress(), '@') ?? '', '+') ?? '';
        $this->client->request('POST', '/api/webhooks/mail/inbound', server: [
            'CONTENT_TYPE' => 'application/json',
            'REMOTE_ADDR' => '127.0.0.1',
            'PHP_AUTH_USER' => $user,
            'PHP_AUTH_PW' => $signedIn ? $secret : $secret . '-not',
        ], content: Json\encode([
            'MessageID' => $id ?? \hash('xxh128', $from . $text),
            'MailboxHash' => $mailbox,
            'From' => $from,
            'FromFull' => ['Email' => $from],
            'TextBody' => $text . "\n\nOn Friday, Soirely wrote:\n> the hosts' message",
            'StrippedTextReply' => $text,
            'Attachments' => [],
        ]));

        return $this->statusCode();
    }

    private function text(string $from, string $body, string $sid): void
    {
        $fields = ['From' => $from, 'To' => '+447700900999', 'Body' => $body, 'MessageSid' => $sid];
        $signature = self::service(TwilioSignature::class);
        $this->client->request(Request::METHOD_POST, self::SMS_PATH, $fields, [], ['HTTP_X_TWILIO_SIGNATURE' => $signature->of($signature->url(self::SMS_PATH), $fields, TextPayer::Organisation)]);
        self::assertSame(200, $this->statusCode());
    }

    private function whatsApp(string $id, string $quote): void
    {
        $message = [
            'from' => Str\trim_left(self::NUMBER, '+'),
            'id' => $id,
            'type' => 'text',
            'text' => ['body' => 'Is parking available?'],
            'context' => ['id' => $quote],
        ];
        $payload = Json\encode(['entry' => [['changes' => [['value' => ['messages' => [$message]]]]]]]);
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
