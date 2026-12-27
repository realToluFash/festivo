<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\GuestMessages\GuestMessageNotice;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\CueTextNumber;
use App\Entity\Event;
use App\Entity\EventLink;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\GuestChannel;
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\LinkPurpose;
use App\Enum\WhatsAppCategory;
use App\Enum\WhatsAppConsentHow;
use App\Enum\WhatsAppConsentSource;
use App\Tests\ApiTestCase;
use App\Tests\Traits\LoadsRateCards;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-206510: a sender with a WhatsApp username arrives with no number, only an ID a receipt has to have verified. */
final class WhatsAppUsernamesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use LoadsRateCards;
    use OnboardsAccounts;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string NUMBER = '+2348031234567';

    private const string OTHER_NUMBER = '+447700900123';

    private const string ID = 'NG.13491208655302741918';

    private const string NEW_ID = 'NG.99991208655302741918';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:00+00:00'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = $this->organisation('Ìrè Events');
        $this->eventId = $this->live($this->organisation);
        $utility = ['en' => WhatsAppCategory::Utility];
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->approved = ['soirely_invitation' => $utility, 'soirely_invitation_no_date' => $utility, 'soirely_invitation_answers_no_date' => $utility];
    }

    #[Test]
    #[TestWith(['sent'])]
    #[TestWith(['delivered'])]
    #[TestWith(['read'])]
    public function aReplyWithNoNumberLandsOnceOnTheGuestAReceiptVerified(string $status): void
    {
        $guest = $this->guest('Emeka Nwosu', self::NUMBER);
        $this->receipt($this->invite()['id'], status: $status);

        $this->write('See you there', id: 'wamid.in');
        $this->write('See you there', id: 'wamid.in');

        self::assertSame([[$guest, 'See you there', self::NUMBER]], $this->received());
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function notEvidence(): iterable
    {
        yield 'a failed receipt' => [['status' => 'failed']];
        yield 'another number' => [['recipient_id' => '447700900123']];
        yield 'no number' => [['recipient_id' => null]];
        yield 'no ID' => [['recipient_user_id' => null]];
        yield 'an ID of the wrong shape' => [['recipient_user_id' => '2348031234567']];
        yield 'a message Soirely never sent' => [['id' => 'wamid.unknown']];
    }

    /** @param array<string, mixed> $changed */
    #[Test]
    #[DataProvider('notEvidence')]
    public function aReceiptThatDoesNotProveTheGuestLinksNobody(array $changed): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $sent = $this->invite()['id'];
        $this->guest('Oliver Grant', self::OTHER_NUMBER);
        $this->receipt($sent, changed: $changed);

        $this->write('See you there');

        self::assertSame([], $this->received());
        self::assertSame(0, $this->rowsIn('whatsapp_identities'));
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function unusable(): iterable
    {
        yield 'no identity' => [[]];
        yield 'an empty one' => [['from' => '', 'from_user_id' => '']];
        yield 'one of the wrong type' => [['from' => null, 'from_user_id' => ['NG.1']]];
        yield 'a username' => [['from_user_id' => '@emeka']];
    }

    /** @param array<string, mixed> $identity */
    #[Test]
    #[DataProvider('unusable')]
    public function aSenderWithNoUsableIdentityIsAcknowledgedAndChangesNothing(array $identity): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->receipt($this->invite()['id']);

        $this->webhook(['messages' => [[...$identity, 'id' => 'wamid.in', 'type' => 'text', 'text' => ['body' => 'STOP']]]]);

        self::assertSame(200, $this->statusCode());
        self::assertSame([[], 0, null], [$this->received(), $this->rowsIn('whatsapp_pending_stops'), $this->stoppedAt()]);
    }

    #[Test]
    public function anUnsignedMessageOrReceiptIsRefusedAndChangesNothing(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $sent = $this->invite()['id'];

        $this->webhook(['statuses' => [['id' => $sent, 'status' => 'read', 'recipient_id' => '2348031234567', 'recipient_user_id' => self::ID]]], signedWith: 'not-the-secret');
        self::assertSame(401, $this->statusCode());
        $this->webhook(['messages' => [['from_user_id' => self::ID, 'id' => 'wamid.in', 'type' => 'text', 'text' => ['body' => 'STOP']]]], signedWith: 'not-the-secret');
        self::assertSame(401, $this->statusCode());

        self::assertSame([0, 0], [$this->rowsIn('whatsapp_identities'), $this->rowsIn('whatsapp_pending_stops')]);
    }

    #[Test]
    public function aProfileNameOrUsernameMatchesNobody(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->invite();

        $this->webhook(['contacts' => [['profile' => ['name' => 'Emeka Nwosu', 'username' => 'emeka'], 'user_id' => self::ID]], 'messages' => [['from_user_id' => self::ID, 'id' => 'wamid.in', 'type' => 'text', 'text' => ['body' => 'Hello']]]]);

        self::assertSame(200, $this->statusCode());
        self::assertSame([], $this->received());
    }

    #[Test]
    public function aLateStopReachesTheNumberThroughEitherNumberOfThePortfolioAndLeavesTextsAndOthersAlone(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->receipt($this->invite()['id']);
        $this->guest('Oliver Grant', self::OTHER_NUMBER);
        self::mockTime(new DateTimeImmutable('2027-02-21T13:20:00+00:00'));

        $this->write('STOP', through: 'development-second');

        self::assertNotNull($this->stoppedAt());
        self::assertNull($this->stoppedAt(self::OTHER_NUMBER));
        self::assertNull(self::service(GuestSuppressions::class)->since($this->organisation->getId(), GuestChannel::Texts, self::NUMBER));
        self::assertNull(self::service(GuestSuppressions::class)->since($this->organisation->getId(), GuestChannel::Email, self::NUMBER));
        self::assertSame([], $this->replies());
        self::assertSame(['stopped'], self::service(Connection::class)->fetchFirstColumn('SELECT kind FROM inbound_messages'));
    }

    #[Test]
    public function aStopHoldsBackAMessageAlreadyQueued(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->receipt($this->invite()['id']);
        $this->queue();

        $this->write('STOP');
        $this->work();

        self::assertCount(1, self::service(RecordingWhatsAppSender::class)->templates);
    }

    #[Test]
    public function theSameIdInAnotherPortfolioIsAnotherPerson(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $sent = $this->invite();
        $this->receipt($sent['id']);

        $this->write('STOP', through: 'development-other');
        $this->write('Hello', id: 'wamid.hello', through: 'development-other');
        $this->tap($sent['message']->quickReplies[0], through: 'development-other');
        $this->write('STOP', id: 'wamid.unlisted', through: 'unlisted');

        self::assertNull($this->stoppedAt());
        self::assertSame([], $this->received());
        self::assertSame(GuestReply::NoReply, $this->replyOf('Emeka Nwosu'));
        self::assertSame(2, $this->rowsIn('whatsapp_pending_stops'));
        self::assertSame(['development-other', 'unlisted'], Vec\map($this->replies(), static fn (array $reply): string => $reply['from']));
    }

    #[Test]
    public function aReceiptFromAnotherPortfolioLinksNobody(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->receipt($this->invite()['id'], through: 'development-other');

        self::assertSame(0, $this->rowsIn('whatsapp_identities'));
    }

    /** @return iterable<string, array{string, string}> */
    public static function stopWords(): iterable
    {
        yield 'a word of no one language' => ['STOP', 'en'];
        yield 'Spanish' => ['BAJA', 'es'];
        yield 'French' => ['ARRÊT', 'fr'];
        yield 'Portuguese' => ['SAIR', 'pt'];
    }

    #[Test]
    #[DataProvider('stopWords')]
    public function anUnmatchedStopIsAnsweredOnceOnTheNumberItReachedAndCostsNoOrganisation(string $word, string $locale): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->invite();
        $spent = $this->rowsIn('usage_reservations') + $this->rowsIn('usage_records');

        $this->write($word, through: 'development-second');
        $this->write($word, through: 'development-second');
        $this->write('STOP', id: 'wamid.again');

        $text = self::words($locale);
        self::assertSame([['from' => 'development-second', 'userId' => self::ID, 'text' => $text]], $this->replies());
        self::assertNull($this->stoppedAt());
        self::assertSame($spent, $this->rowsIn('usage_reservations') + $this->rowsIn('usage_records'));
        self::assertStringNotContainsString(self::ID, Json\encode(self::service(Connection::class)->fetchAllAssociative('SELECT * FROM whatsapp_pending_stops')));
    }

    #[Test]
    public function anUnmatchedOrdinaryReplyIsNeitherAnsweredNorShown(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->invite();

        $this->write('See you there');

        self::assertSame([[], []], [$this->replies(), $this->received()]);
    }

    #[Test]
    public function aStopDeliveredAfterItsSessionClosedIsKeptUnanswered(): void
    {
        $this->write('STOP', at: new DateTimeImmutable('2026-11-20T13:20:00+00:00'));
        self::assertSame([[], 1], [$this->replies(), $this->rowsIn('whatsapp_pending_stops')]);

        $this->write('STOP', id: 'wamid.second');
        self::assertCount(1, $this->replies());
    }

    #[Test]
    public function aRefusedAnswerIsGivenToTheNextStop(): void
    {
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->refused = [self::ID];
        $this->write('STOP');
        self::assertSame(200, $this->statusCode());
        self::assertSame([], $this->replies());

        $sender->refused = [];
        $this->write('STOP', id: 'wamid.second');

        self::assertCount(1, $this->replies());
    }

    #[Test]
    public function anAnswerMetaMayHaveSentIsNotGivenAgain(): void
    {
        $sender = self::service(RecordingWhatsAppSender::class);
        $sender->refused = [self::ID];
        $sender->refusedWith = 502;
        $this->write('STOP');

        $sender->refused = [];
        $this->write('STOP', id: 'wamid.second');

        self::assertSame([], $this->replies());
    }

    #[Test]
    public function aKeptStopIsAppliedByTheFirstReceiptBeforeAQueuedMessageGoes(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->write('STOP');
        $sent = $this->invite();
        self::assertSame(self::NUMBER, $sent['to'], 'a first message still goes while the ID is unknown');
        $this->queue();

        self::mockTime(new DateTimeImmutable('2026-11-21T13:25:00+00:00'));
        $this->receipt($sent['id']);
        $this->work();

        self::assertSame('2026-11-21T13:20:00', $this->stoppedAt()?->format('Y-m-d\TH:i:s'));
        self::assertCount(1, self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame(0, $this->rowsIn('whatsapp_pending_stops'));
    }

    #[Test]
    public function aKeptStopDoesNotUndoWhatTheGuestAgreedToAfterIt(): void
    {
        $guest = $this->guest('Emeka Nwosu', self::NUMBER, agrees: false);
        $this->write('STOP');
        self::mockTime(new DateTimeImmutable('2026-11-21T14:20:00+00:00'));
        self::service(WhatsAppConsents::class)->byGuest($this->entity($guest), WhatsAppConsentSource::YourMessages, ['label' => 'WhatsApp', 'line' => 'Reply STOP at any time to end them.', 'language' => 'en']);

        $this->receipt($this->invite()['id']);

        self::assertNull($this->stoppedAt());
    }

    #[Test]
    public function aKeptStopErasesTheCueTextNumbersFromBeforeItAndLeavesTheLater(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $before = $this->cueNumber('ada', '2026-11-21T13:00:00', '2026-11-21T13:05:00');
        $this->write('STOP');
        $proved = $this->cueNumber('bisi', '2026-11-21T13:15:00', '2026-11-21T13:25:00');
        $pending = $this->cueNumber('chidi', '2026-11-21T13:25:00', null);

        self::mockTime(new DateTimeImmutable('2026-11-21T14:00:00+00:00'));
        $this->receipt($this->invite()['id']);

        self::assertNotNull($this->stoppedAt());
        self::assertSame([$proved, $pending], $this->cueNumbers(), $before . ' was on before the STOP');
    }

    #[Test]
    public function aStopDeliveredAgainLeavesACueTextNumberProvedSince(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->receipt($this->invite()['id']);
        $sentAt = new DateTimeImmutable('2026-11-21T13:20:00+00:00');
        $this->write('STOP', at: $sentAt);
        $since = $this->cueNumber('ada', '2026-11-21T13:30:00', '2026-11-21T13:35:00');

        self::mockTime(new DateTimeImmutable('2026-11-21T14:00:00+00:00'));
        $this->write('STOP', at: $sentAt);

        self::assertSame([$since], $this->cueNumbers());
    }

    #[Test]
    public function aTapWithNoNumberAnswersOnlyForThePersonItsMessageReached(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->guest('Oliver Grant', self::OTHER_NUMBER);
        $this->send(['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => [['type' => 'notInvited']], 'channels' => ['whatsapp']]);
        $this->work();
        $sent = self::service(RecordingWhatsAppSender::class)->templates;
        $emekas = Vec\filter($sent, static fn (array $one): bool => self::NUMBER === $one['to'])[0];
        $olivers = Vec\filter($sent, static fn (array $one): bool => self::OTHER_NUMBER === $one['to'])[0];
        $no = $emekas['message']->quickReplies[0];

        $this->tap($no);
        self::assertSame(GuestReply::NoReply, $this->replyOf('Emeka Nwosu'), 'the ID is not known yet');

        $this->receipt($olivers['id'], self::NEW_ID, self::OTHER_NUMBER);
        $this->receipt($emekas['id']);
        $this->tap($no, self::NEW_ID);
        $this->tap(Str\repeat('a', 32));
        $this->tap($no, quoted: 'wamid.another');
        $this->work();
        self::assertSame(GuestReply::NoReply, $this->replyOf('Emeka Nwosu'));
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->sessionTexts);

        $this->tap($no, quoted: $emekas['id']);
        $this->tap($no, quoted: $emekas['id']);
        $this->work();
        self::assertSame(GuestReply::NotComing, $this->replyOf('Emeka Nwosu'));
        self::assertSame([self::NUMBER], Vec\map(self::service(RecordingWhatsAppSender::class)->sessionTexts, static fn (array $text): string => $text['to']));
    }

    #[Test]
    public function aRemindersButtonIsHeldToTheSameCheck(): void
    {
        $guest = $this->guest('Emeka Nwosu', self::NUMBER);
        $sent = $this->invite();
        self::service(Connection::class)->executeStatement("UPDATE notification_deliveries SET type = 'guest.answerReminder' WHERE type = ?", [GuestMessageNotice::NAME]);

        $this->tap($sent['message']->quickReplies[1]);
        self::assertSame(GuestReply::NoReply, $this->replyOf('Emeka Nwosu'));

        $this->receipt($sent['id']);
        $this->tap($sent['message']->quickReplies[1], id: 'wamid.second');

        self::assertSame(GuestReply::Maybe, $this->replyOf('Emeka Nwosu'));
        self::assertSame(GuestReplySource::WhatsAppReminderButton, $this->entity($guest)->getReplySource());
    }

    #[Test]
    #[TestWith(['user_changed_user_id'])]
    #[TestWith(['user_changed_number'])]
    public function aChangedIdRetiresTheOldOneAndOnlyALaterMessageLinksTheNew(string $type): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $first = $this->invite();
        $this->receipt($first['id']);
        self::mockTime(new DateTimeImmutable('2026-11-21T14:00:00+00:00'));

        $this->change($type);
        $this->change($type);
        $this->receipt($first['id'], status: 'read');
        $this->receipt($first['id'], self::NEW_ID, status: 'read');
        self::assertSame([], $this->links(), 'neither ID is proved by a message sent before the change');
        $this->write('Hello from the old ID', id: 'wamid.old');
        $this->tap($first['message']->quickReplies[0], self::NEW_ID);

        self::mockTime(new DateTimeImmutable('2026-11-21T15:00:00+00:00'));
        $second = $this->message();
        $this->receipt($second, self::NEW_ID);
        $this->receipt($first['id'], status: 'read');
        $this->change($type);
        self::assertSame([[self::NEW_ID, self::NUMBER]], $this->links());

        $this->tap($first['message']->quickReplies[0], self::NEW_ID, id: 'wamid.tap.second');
        self::assertSame(GuestReply::NoReply, $this->replyOf('Emeka Nwosu'), 'the invitation went to whoever had the number before');
        $this->write('Hello from the new ID', self::NEW_ID, id: 'wamid.new');
        self::assertSame(['Hello from the new ID'], Vec\map($this->received(), static fn (array $row): mixed => $row[1]));
    }

    #[Test]
    public function aReplacementInheritsNoStopKeptForTheOldId(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->write('STOP');
        $this->change('user_changed_user_id');
        self::mockTime(new DateTimeImmutable('2026-11-21T15:00:00+00:00'));

        $this->receipt($this->invite()['id'], self::NEW_ID);

        self::assertSame([[self::NEW_ID, self::NUMBER]], $this->links());
        self::assertNull($this->stoppedAt());
    }

    #[Test]
    public function anOptOutOnTheNumberOutlivesTheChangeOfItsId(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->receipt($this->invite()['id']);
        $this->write('STOP');
        $stopped = $this->stoppedAt();

        $this->change('user_changed_user_id');

        self::assertNotNull($stopped);
        self::assertEquals($stopped, $this->stoppedAt());
    }

    #[Test]
    public function aConflictingReceiptNeedsAMessageSentAfterTheOneThatVerifiedTheLink(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $first = $this->invite()['id'];
        $this->receipt($first);

        $this->receipt($first, self::NEW_ID);
        self::assertSame([[self::ID, self::NUMBER]], $this->links());

        self::mockTime(new DateTimeImmutable('2026-11-21T15:00:00+00:00'));
        $this->receipt($this->message(), self::NEW_ID);
        $this->receipt($first, status: 'read');
        self::assertSame([[self::NEW_ID, self::NUMBER]], $this->links());
    }

    #[Test]
    public function aLinkGrantsNothingToAnOrganisationWithoutTheNumber(): void
    {
        $this->guest('Emeka Nwosu', self::NUMBER);
        $this->receipt($this->invite()['id']);
        $other = $this->organisation('Another House');
        $here = $this->eventId;
        $this->eventId = $this->live($other);
        $this->guest('Emeka Nwosu', self::OTHER_NUMBER);

        $this->write('See you there');
        $this->write('STOP', id: 'wamid.stop');

        self::assertSame([$here], self::service(Connection::class)->fetchFirstColumn('SELECT DISTINCT event_id FROM inbound_messages'));
        self::assertNull(self::service(GuestSuppressions::class)->since($other->getId(), GuestChannel::WhatsApp, self::NUMBER));
    }

    #[Test]
    public function theLinkGoesWithTheLastGuestWhoHoldsTheNumberAndTheOptOutStays(): void
    {
        $one = $this->guest('Emeka Nwosu', self::NUMBER);
        $this->receipt($this->invite()['id']);
        $two = $this->guest('Ada Nwosu', self::NUMBER);
        $this->write('STOP');

        $this->entity($one)->setMobile(null);
        self::em()->flush();
        self::assertCount(1, $this->links(), 'another guest still holds it');

        self::service(Connection::class)->executeStatement('DELETE FROM guests WHERE id = ?', [$two]);
        self::assertSame([], $this->links());
        self::assertNotNull($this->stoppedAt());
    }

    /** One lock per number ran Postgres out of lock slots when a purge deleted 15,000 guests. */
    #[Test]
    public function deletingManyGuestsAtOnceHoldsABoundedNumberOfLocks(): void
    {
        $guest = $this->guest('Emeka Nwosu', self::NUMBER);
        $connection = self::service(Connection::class);
        $connection->executeStatement(<<<'SQL'
            INSERT INTO guests
            SELECT (jsonb_populate_record(g, jsonb_build_object('id', gen_random_uuid(), 'add_key', NULL, 'mobile', '+23480' || (10000000 + n), 'link_token', md5('link' || n), 'check_in_code', md5('code' || n)))).*
            FROM guests g, generate_series(1, 1000) n
            WHERE g.id = ?
            SQL, [$guest]);
        $locks = static fn (): int => Type\int()->coerce($connection->fetchOne("SELECT COUNT(*) FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid()"));
        $before = $locks();

        self::assertSame(1000, $connection->executeStatement("DELETE FROM guests WHERE mobile LIKE '+23480%' AND id <> ?", [$guest]));

        self::assertLessThanOrEqual(256, $locks() - $before);
    }

    #[Test]
    public function aReceiptAfterTheNumberIsGoneLinksNobody(): void
    {
        $guest = $this->guest('Emeka Nwosu', self::NUMBER);
        $sent = $this->invite()['id'];
        $this->entity($guest)->setMobile(null);
        self::em()->flush();

        $this->receipt($sent);

        self::assertSame([], $this->links());
    }

    #[Test]
    public function aSenderWithANumberIsTreatedAsBeforeAndTeachesNothing(): void
    {
        $guest = $this->guest('Emeka Nwosu', self::NUMBER);

        $this->webhook(['messages' => [['from' => '2348031234567', 'from_user_id' => self::ID, 'id' => 'wamid.in', 'type' => 'text', 'text' => ['body' => 'Hello']]]]);
        self::assertSame([[$guest, 'Hello', self::NUMBER]], $this->received());
        $this->webhook(['messages' => [['from' => '2348031234567', 'from_user_id' => self::ID, 'id' => 'wamid.stop', 'type' => 'text', 'text' => ['body' => 'STOP']]]]);

        self::assertNotNull($this->stoppedAt());
        self::assertSame([[], []], [$this->links(), $this->replies()]);
    }

    /** @return array{to: string, message: \App\Domain\Messaging\WhatsApp\Model\WhatsAppTemplateMessage, id: string} */
    private function invite(): array
    {
        $this->send(['kind' => 'invitation', 'audience' => 'conditions', 'conditions' => [['type' => 'notInvited']], 'channels' => ['whatsapp']]);
        $this->work();

        return Vec\reverse(self::service(RecordingWhatsAppSender::class)->templates)[0] ?? self::fail('nothing was sent');
    }

    private function queue(): void
    {
        $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['whatsapp']]);
    }

    private function message(): string
    {
        $this->queue();
        $this->work();

        return (Vec\reverse(self::service(RecordingWhatsAppSender::class)->templates)[0] ?? self::fail('nothing was sent'))['id'];
    }

    /** @param array<string, mixed> $message */
    private function send(array $message): void
    {
        $sent = $this->as('POST', '/api/events/' . $this->eventId . '/messages', $message);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }
    }

    /** @param array<string, mixed> $changed */
    private function receipt(string $messageId, string $userId = self::ID, string $number = self::NUMBER, string $status = 'delivered', string $through = 'development', array $changed = []): void
    {
        $this->webhook(['statuses' => [[
            'id' => $messageId,
            'status' => $status,
            'recipient_id' => Str\trim_left($number, '+'),
            'recipient_user_id' => $userId,
            ...$changed,
        ]]], $through);
        self::assertSame(200, $this->statusCode());
    }

    private function write(string $body, string $userId = self::ID, string $id = 'wamid.in', string $through = 'development', ?DateTimeImmutable $at = null): void
    {
        $this->webhook(['messages' => [['from_user_id' => $userId, 'id' => $id, 'timestamp' => $this->stamp($at), 'type' => 'text', 'text' => ['body' => $body]]]], $through);
        self::assertSame(200, $this->statusCode());
    }

    private function tap(string $payload, string $userId = self::ID, string $id = 'wamid.tap', string $through = 'development', ?string $quoted = null): void
    {
        $this->webhook(['messages' => [[
            'from_user_id' => $userId,
            'id' => $id,
            'timestamp' => $this->stamp(null),
            'type' => 'button',
            'button' => ['payload' => $payload],
            ...null === $quoted ? [] : ['context' => ['id' => $quoted]],
        ]]], $through);
        self::assertSame(200, $this->statusCode());
    }

    private function change(string $type): void
    {
        $this->webhook(['messages' => [[
            'id' => 'wamid.change',
            'timestamp' => (string) new DateTimeImmutable('2026-11-21T14:00:00+00:00')->getTimestamp(),
            'type' => 'system',
            'system' => ['type' => $type, 'user_id' => self::NEW_ID, 'previous_user_id' => self::ID],
            ...'user_changed_number' === $type ? ['from' => '2348031234567'] : [],
        ]]]);
        self::assertSame(200, $this->statusCode());
    }

    private function stamp(?DateTimeImmutable $at): string
    {
        return (string) ($at ?? self::service(ClockInterface::class)->now())->getTimestamp();
    }

    /** @param array<string, mixed> $value */
    private function webhook(array $value, string $through = 'development', string $signedWith = 'development-app-secret'): void
    {
        $body = Json\encode(['object' => 'whatsapp_business_account', 'entry' => [['id' => '1', 'changes' => [['field' => 'messages', 'value' => ['messaging_product' => 'whatsapp', 'metadata' => ['phone_number_id' => $through], ...$value]]]]]]);

        $this->client->request('POST', '/api/webhooks/whatsapp', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => 'sha256=' . \hash_hmac('sha256', $body, $signedWith),
        ], content: $body);
    }

    /** @return list<array{from: string, userId: string, text: string}> */
    private function replies(): array
    {
        return self::service(RecordingWhatsAppSender::class)->repliesToUserIds;
    }

    /** @return list<array{mixed, mixed, mixed}> */
    private function received(): array
    {
        return Vec\map(
            self::service(Connection::class)->fetchAllAssociative('SELECT guest_id, body, sender FROM inbound_messages ORDER BY id'),
            static fn (array $row): array => [$row['guest_id'], $row['body'], $row['sender']],
        );
    }

    /** @return list<array{mixed, mixed}> */
    private function links(): array
    {
        return Vec\map(
            self::service(Connection::class)->fetchAllAssociative('SELECT user_id, number FROM whatsapp_identities ORDER BY user_id'),
            static fn (array $row): array => [$row['user_id'], $row['number']],
        );
    }

    private function cueNumber(string $owner, string $askedAt, ?string $provedAt): string
    {
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');
        $link = new EventLink($event, LinkPurpose::Cues, $owner, SecureRandom\string(32), SecureRandom\string(64));
        $number = new CueTextNumber($link, self::NUMBER, 'NG', 'en');
        $number->setVerifiedAt(null === $provedAt ? null : new DateTimeImmutable($provedAt . '+00:00'));
        self::em()->persist($link);
        self::em()->persist($number);
        self::em()->flush();
        $id = $number->getId()->toRfc4122();
        self::service(Connection::class)->executeStatement('UPDATE cue_text_numbers SET created_at = ? WHERE id = ?', [$askedAt, $id]);
        self::em()->clear();

        return $id;
    }

    /** @return list<mixed> */
    private function cueNumbers(): array
    {
        return self::service(Connection::class)->fetchFirstColumn('SELECT id FROM cue_text_numbers ORDER BY created_at');
    }

    private function rowsIn(string $table): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM ' . $table));
    }

    private function stoppedAt(string $number = self::NUMBER): ?DateTimeImmutable
    {
        return self::service(GuestSuppressions::class)->since($this->organisation->getId(), GuestChannel::WhatsApp, $number);
    }

    private function replyOf(string $name): GuestReply
    {
        return GuestReply::from(Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT reply FROM guests WHERE full_name = ?', [$name])));
    }

    /** The words the linguist settled on sc-206620. */
    private static function words(string $locale): string
    {
        return [
            'en' => "Soirely could not match this WhatsApp account to a guest record.\n\nOpen your invitation page and choose ‘Choose how … can reach you’. In ‘Your messages’, turn off WhatsApp.\n\nIf you cannot open the page or find that option, use ‘Block’ in this WhatsApp chat.",
            'es' => "Soirely no ha podido asociar esta cuenta de WhatsApp con una ficha de invitado.\n\nAbra la página de su invitación y seleccione «Elija cómo puede contactarle …». En «Sus mensajes», desactive WhatsApp.\n\nSi no puede abrir la página o no encuentra esa opción, use «Bloquear» en este chat de WhatsApp.",
            'fr' => "Soirely n’a pas pu associer ce compte WhatsApp à une fiche d’invité.\n\nOuvrez la page de votre invitation et sélectionnez «\u{a0}Choisissez comment … peut vous joindre\u{a0}». Dans «\u{a0}Vos messages\u{a0}», désactivez WhatsApp.\n\nSi vous ne pouvez pas ouvrir la page ou trouver cette option, utilisez «\u{a0}Bloquer\u{a0}» dans cette discussion WhatsApp.",
            'pt' => "A Soirely não conseguiu associar esta conta do WhatsApp a uma ficha de convidado.\n\nAbra a página do seu convite e selecione «Escolha como … pode entrar em contacto consigo». Em «As suas mensagens», desative o WhatsApp.\n\nSe não conseguir abrir a página ou encontrar essa opção, use «Bloquear» nesta conversa do WhatsApp.",
        ][$locale] ?? self::fail('no words');
    }

    private function guest(string $name, string $mobile, bool $agrees = true): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => SecureRandom\string(12, 'abcdefghijklmnopqrstuvwxyz') . '@example.test', 'companions' => []]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
        $this->entity($id)->setMobile($mobile);
        self::em()->flush();

        if ($agrees) {
            $guest = $this->entity($id);
            self::service(WhatsAppConsents::class)->byHost($guest, self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), WhatsAppConsentHow::InPerson);
        }

        return $id;
    }

    private function entity(string $id): Guest
    {
        self::em()->clear();

        return self::em()->find(Guest::class, $id) ?? self::fail('no guest');
    }

    private function organisation(string $name): Organisation
    {
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, 'NG', 'Africa/Lagos');
        self::em()->flush();
        self::em()->getConnection()->executeStatement('UPDATE billing_accounts SET credit_balance = 100000 WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)', [$organisation->getId()->toRfc4122()]);

        return $organisation;
    }

    private function live(Organisation $organisation): string
    {
        $body = $this->as('POST', '/api/orgs/' . $organisation->getId()->toRfc4122() . '/events', ['name' => "Amara & Tobi's wedding", 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode());

        return $id;
    }

    /** @param array<string, mixed>|null $body */
    private function as(string $method, string $path, ?array $body = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_IDEMPOTENCY_KEY' => SecureRandom\string(16),
        ], content: null === $body ? null : Json\encode($body));
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
