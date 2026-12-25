<?php

declare(strict_types=1);

namespace App\Tests\Functional;

use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\RunOfShow\Cue\Texts\CueTextRun;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\PhoneCodeChannels;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\GuestChannel;
use App\Enum\RealtimeTopic;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Traits\LoadsRateCards;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\ReadsSentPhoneCodes;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Iter;
use Psl\Json;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\ClockInterface;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Contracts\Translation\TranslatorInterface;

/** sc-206843: a cue owner on no guest list whose number Meta leaves out stops their cue texts with STOP, once a receipt on one of those texts has verified their WhatsApp ID. */
final class CueWhatsAppStopTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use LoadsRateCards;
    use OnboardsAccounts;
    use ReadsSentPhoneCodes;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const string TUNDES = '+2348031234567';

    private const string BISIS = '+2348037654321';

    private const string ID = 'NG.13491208655302741918';

    private const string NEW_ID = 'NG.99991208655302741918';

    private User $owner;

    private Organisation $organisation;

    private string $eventId;

    /** @var array<string, string> item ids by title */
    private array $items = [];

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        self::getContainer()->set(PhoneCodeChannels::class, new PhoneCodeChannels(true, 'US'));
        self::mockTime(new DateTimeImmutable('2027-03-06T11:00:00Z'));
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Funmi Adeyemi', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'NG', 'Africa/Lagos');
        self::em()->flush();
        $this->eventId = $this->live();
        $this->item('Welcome', '14:00', 'Tunde');
        $this->item('Ceremony', '14:05', 'Bisi');
        $this->item('First dance', '14:08', 'Tunde');
        $this->setCredits(100000);
    }

    #[Test]
    #[TestWith(['sent'])]
    #[TestWith(['delivered'])]
    #[TestWith(['read'])]
    public function aStopWithNoNumberEndsTheCueTextsAReceiptVerifiedAndNoOneElses(string $status): void
    {
        $token = $this->turnOn('Tunde', self::TUNDES);
        $this->turnOn('Bisi', self::BISIS);
        $this->receipt($this->textAt('2027-03-06T12:50:00Z'), status: $status);
        $held = $this->holds();
        $hub = self::service(RecordingHub::class);
        $hub->published = [];

        $this->stop();

        self::assertNull($this->texts($token)['on']);
        self::assertSame([self::BISIS], $this->numbers());
        self::assertSame($held - 1, $this->holds(), "the hold for Tunde's First dance is given back");
        self::assertNotNull($hub->lastOn(RealtimeTopic::EventScreens->for($this->eventId)), 'an open cue page is told');
        self::assertSame([], $this->replies());

        $this->runAt('2027-03-06T12:55:00Z');
        $this->runAt('2027-03-06T12:58:00Z');
        self::assertSame([self::TUNDES, self::BISIS], Vec\map(self::service(RecordingWhatsAppSender::class)->templates, static fn (array $sent): string => $sent['to']));
    }

    #[Test]
    public function theSameStopOrReceiptAgainChangesNothingMore(): void
    {
        $this->turnOn('Tunde', self::TUNDES);
        $sent = $this->textAt('2027-03-06T12:50:00Z');
        $this->receipt($sent);
        $this->stop();
        $held = $this->holds();

        $this->stop();
        $this->receipt($sent, status: 'read');
        $this->stop();

        self::assertSame([[], 0, 0, $held], [$this->replies(), $this->rowsIn('whatsapp_pending_stops'), $this->rowsIn('cue_text_whatsapp_ids'), $this->holds()]);
    }

    #[Test]
    public function aStopMonthsAfterTheLastMessageStillEndsThemWithNoCueLeft(): void
    {
        $token = $this->turnOn('Tunde', self::TUNDES);
        $this->receipt($this->textAt('2027-03-06T12:50:00Z'));
        self::service(Connection::class)->executeStatement("UPDATE schedule_items SET started_at = '2027-03-06 14:00:00', ended_at = '2027-03-06 14:30:00' WHERE title <> 'First dance'");
        self::service(Connection::class)->executeStatement("UPDATE schedule_items SET started_at = '2027-03-06 15:00:00' WHERE title = 'First dance'");
        self::em()->clear();
        self::assertSame([], $this->texts($token)['cues'], 'the card is gone');

        self::mockTime(new DateTimeImmutable('2027-05-06T12:50:00Z'));
        $this->stop();

        self::assertSame([[], []], [$this->numbers(), $this->replies()]);
    }

    #[Test]
    public function aStopCancelsACorrectionStillQueued(): void
    {
        $this->turnOn('Tunde', self::TUNDES);
        $this->receipt($this->textAt('2027-03-06T12:50:00Z'));
        $this->moveWelcome('14:10');
        self::service(Connection::class)->executeStatement('UPDATE usage_totals SET included_used = 100000');
        $this->setCredits(0);
        $this->runAt('2027-03-06T12:51:00Z');
        self::assertSame('pending', $this->correction());

        $this->stop();

        self::assertSame('cancelled', $this->correction());
        self::assertSame([], $this->numbers());
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function notEvidence(): iterable
    {
        yield 'a failed receipt' => [['status' => 'failed']];
        yield 'another number' => [['recipient_id' => '2348037654321']];
        yield 'no number' => [['recipient_id' => null]];
        yield 'no ID' => [['recipient_user_id' => null]];
        yield 'a username' => [['recipient_user_id' => '@tunde']];
        yield 'a message Soirely never sent' => [['id' => 'wamid.unknown']];
    }

    /** @param array<string, mixed> $changed */
    #[Test]
    #[DataProvider('notEvidence')]
    public function aReceiptThatDoesNotProveTheOwnerLinksNobodyAndTheirStopIsKept(array $changed): void
    {
        $this->turnOn('Tunde', self::TUNDES);
        $this->turnOn('Bisi', self::BISIS);
        $this->receipt($this->textAt('2027-03-06T12:50:00Z'), changed: $changed);

        $this->stop();

        self::assertCount(2, $this->numbers());
        self::assertSame([0, 1], [$this->rowsIn('cue_text_whatsapp_ids'), $this->rowsIn('whatsapp_pending_stops')]);
        self::assertCount(1, $this->replies());
    }

    #[Test]
    public function aReceiptOnTheCodeAloneLinksNobody(): void
    {
        $this->turnOn('Tunde', self::TUNDES);

        $this->receipt(Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT whatsapp_message_id FROM cue_text_codes')));

        self::assertSame(0, $this->rowsIn('cue_text_whatsapp_ids'));
    }

    #[Test]
    public function aReceiptAfterTheTextIsChargedAndItsNumberClearedStillLinks(): void
    {
        $this->turnOn('Tunde', self::TUNDES);
        $sent = $this->textAt('2027-03-06T12:50:00Z');
        self::service(Connection::class)->executeStatement('UPDATE notification_deliveries SET address = NULL, usage_reservation_id = NULL');

        $this->receipt($sent, status: 'read');

        self::assertSame([[self::TUNDES, self::ID]], $this->links());
    }

    #[Test]
    #[TestWith(['BAJA', 'es'])]
    #[TestWith(['STOP', 'en'])]
    public function aKeptStopIsAnsweredOnceAndAppliedByTheNextTextsReceipt(string $word, string $locale): void
    {
        $this->turnOn('Tunde', self::TUNDES);
        $this->stop($word);
        self::assertSame([self::TUNDES], $this->numbers());
        self::assertSame([$this->words($locale)], Vec\map($this->replies(), static fn (array $reply): string => $reply['text']));

        $sent = $this->textAt('2027-03-06T12:50:00Z');
        $this->receipt($sent);
        self::assertSame([[], 0], [$this->numbers(), $this->rowsIn('whatsapp_pending_stops')]);

        $held = $this->holds();
        $this->stop($word, at: new DateTimeImmutable('2027-03-06T11:00:00Z'));
        $this->receipt($sent, status: 'read');
        $this->runAt('2027-03-06T12:58:00Z');
        self::assertSame([$held, 0], [$this->holds(), $this->rowsIn('whatsapp_pending_stops')]);
        self::assertCount(1, $this->replies());
        self::assertCount(1, self::service(RecordingWhatsAppSender::class)->templates);
    }

    #[Test]
    public function aKeptStopLeavesTextsTurnedOnAfterIt(): void
    {
        $this->stop();
        self::mockTime(new DateTimeImmutable('2027-03-06T11:30:00Z'));
        $this->turnOn('Tunde', self::TUNDES);

        $this->receipt($this->textAt('2027-03-06T12:50:00Z'));
        $this->stop(at: new DateTimeImmutable('2027-03-06T11:00:00Z'));

        self::assertSame([[self::TUNDES, self::ID]], $this->links());
        self::assertSame(0, $this->rowsIn('whatsapp_pending_stops'));
        self::assertCount(1, $this->replies());
    }

    #[Test]
    #[TestWith(['stop'])]
    #[TestWith(['stopFromTheNumber'])]
    #[TestWith(['change'])]
    #[TestWith(['replace'])]
    #[TestWith(['finished'])]
    #[TestWith(['deleted'])]
    #[TestWith(['linkGone'])]
    public function theLinkGoesWithTheNumberAndAnOldReceiptBringsNothingBack(string $how): void
    {
        $token = $this->turnOn('Tunde', self::TUNDES);
        $sent = $this->textAt('2027-03-06T12:50:00Z');
        $this->receipt($sent);
        self::assertSame([[self::TUNDES, self::ID]], $this->links());
        $connection = self::service(Connection::class);

        match ($how) {
            'stop' => $this->post('/api/cue-links/texts/stop', ['token' => $token]),
            'stopFromTheNumber' => $this->webhook(['messages' => [['from' => Str\trim_left(self::TUNDES, '+'), 'id' => 'wamid.numbered', 'type' => 'text', 'text' => ['body' => 'STOP']]]]),
            'change' => $this->turnOn('Tunde', self::BISIS),
            'replace' => $this->as('POST', '/api/events/' . $this->eventId . '/cue-links/replace', ['owner' => 'Tunde']),
            'finished' => $connection->executeStatement("UPDATE events SET status = 'ended', ended_at = '2027-03-06 12:50:00' WHERE id = ?", [$this->eventId]),
            'deleted' => $connection->executeStatement("UPDATE events SET deleted_at = '2027-03-06 12:50:00' WHERE id = ?", [$this->eventId]),
            default => $connection->executeStatement("DELETE FROM event_links WHERE purpose = 'cue-link'"),
        };
        self::em()->clear();
        $this->runAt('2027-03-06T12:51:00Z');
        self::assertSame(0, $this->rowsIn('cue_text_whatsapp_ids'));

        $again = Iter\contains(['stop', 'stopFromTheNumber', 'replace'], $how);
        $again && $this->turnOn('Tunde', self::TUNDES);
        $this->receipt($sent, status: 'read');
        $this->stop();

        self::assertSame(0, $this->rowsIn('cue_text_whatsapp_ids'));
        self::assertSame(match (true) {
            $again => [self::TUNDES],
            'change' === $how => [self::BISIS],
            default => [],
        }, $this->numbers());
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function changes(): iterable
    {
        yield 'naming the old ID' => [['system' => ['type' => 'user_changed_user_id', 'user_id' => self::NEW_ID, 'previous_user_id' => self::ID]]];
        yield 'naming only the number' => [['from' => '2348031234567', 'system' => ['type' => 'user_changed_user_id', 'user_id' => self::NEW_ID]]];
    }

    /** @param array<string, mixed> $notice */
    #[Test]
    #[DataProvider('changes')]
    public function aChangedIdIsRetiredAndOnlyALaterTextLinksTheNewOne(array $notice): void
    {
        $this->turnOn('Tunde', self::TUNDES);
        $first = $this->textAt('2027-03-06T12:50:00Z');
        $this->receipt($first);
        self::mockTime(new DateTimeImmutable('2027-03-06T12:50:30Z'));

        $this->webhook(['messages' => [['id' => 'wamid.change', 'type' => 'system', ...$notice]]]);
        $this->receipt($first, status: 'read');
        $this->receipt($first, self::NEW_ID, status: 'read');
        self::assertSame([], $this->links());

        $this->moveWelcome('14:10');
        $this->receipt($this->textAt('2027-03-06T12:51:00Z'), self::NEW_ID);
        $this->receipt($first, status: 'read');
        self::assertSame([[self::TUNDES, self::NEW_ID]], $this->links());

        $this->stop();
        self::assertSame([self::TUNDES], $this->numbers(), 'the retired ID speaks for nobody');
        $this->stop(userId: self::NEW_ID, id: 'wamid.new');
        self::assertSame([], $this->numbers());
    }

    #[Test]
    public function aConflictingReceiptNeedsALaterText(): void
    {
        $this->turnOn('Tunde', self::TUNDES);
        $first = $this->textAt('2027-03-06T12:50:00Z');
        $this->receipt($first);
        $this->receipt($first, self::NEW_ID);
        self::assertSame([[self::TUNDES, self::ID]], $this->links());

        $this->moveWelcome('14:10');
        $this->receipt($this->textAt('2027-03-06T12:51:00Z'), self::NEW_ID);
        $this->receipt($first, status: 'read');

        self::assertSame([[self::TUNDES, self::NEW_ID]], $this->links());
    }

    #[Test]
    public function aLateGuestReceiptCannotBringBackAnIdALaterTextReplaced(): void
    {
        $this->guestAt(self::TUNDES);
        $this->turnOn('Tunde', self::TUNDES);
        $this->receipt($this->textAt('2027-03-06T12:50:00Z'));
        $this->moveWelcome('14:10');
        $this->receipt($this->textAt('2027-03-06T12:51:00Z'), self::NEW_ID);
        $this->guestMessage('wamid.guest-early', '2027-03-06 12:40:00');
        $this->guestMessage('wamid.guest-late', '2027-03-06 12:52:00');

        $this->receipt('wamid.guest-early', status: 'read');
        self::assertSame(0, $this->rowsIn('whatsapp_identities'));
        $this->stop();
        self::assertSame([[self::TUNDES, self::NEW_ID]], $this->links());

        $this->receipt('wamid.guest-late', self::NEW_ID, status: 'read');
        self::assertSame(1, $this->rowsIn('whatsapp_identities'));
    }

    #[Test]
    public function aLaterTextToAnotherNumberTakesTheIdFromTheFirst(): void
    {
        $this->turnOn('Tunde', self::TUNDES);
        $this->turnOn('Bisi', self::BISIS);
        $first = $this->textAt('2027-03-06T12:50:00Z');
        $this->receipt($first);

        $this->receipt($this->textAt('2027-03-06T12:55:00Z'), number: self::BISIS);
        $this->receipt($first, status: 'read');
        self::assertSame([[self::BISIS, self::ID]], $this->links());

        $this->stop();
        self::assertSame([self::TUNDES], $this->numbers());
    }

    #[Test]
    public function theSameIdInAnotherPortfolioStopsNothing(): void
    {
        $this->turnOn('Tunde', self::TUNDES);
        $sent = $this->textAt('2027-03-06T12:50:00Z');
        $this->receipt($sent, through: 'development-other');
        self::assertSame([], $this->links());
        $this->receipt($sent);

        $this->stop(through: 'development-other');

        self::assertSame([self::TUNDES], $this->numbers());
    }

    #[Test]
    public function anUnsignedWebhookOrOneWithNoSenderChangesNothing(): void
    {
        $this->turnOn('Tunde', self::TUNDES);
        $sent = $this->textAt('2027-03-06T12:50:00Z');
        $receipt = ['statuses' => [['id' => $sent, 'status' => 'read', 'recipient_id' => '2348031234567', 'recipient_user_id' => self::ID]]];
        $stop = ['id' => 'wamid.stop', 'type' => 'text', 'text' => ['body' => 'STOP']];

        $this->webhook($receipt, signedWith: 'not-the-secret', status: 401);
        self::assertSame([], $this->links());
        $this->webhook($receipt);
        $this->webhook(['messages' => [['from_user_id' => self::ID, ...$stop]]], signedWith: 'not-the-secret', status: 401);
        $this->webhook(['messages' => [$stop]]);

        self::assertSame([[self::TUNDES, self::ID]], $this->links());
        self::assertSame([[], 0, 0], [$this->replies(), $this->rowsIn('whatsapp_pending_stops'), $this->rowsIn('whatsapp_handled_stops')]);
    }

    #[Test]
    public function aCueLinkShowsNothingInAGuestsConversationAndItsStopStillOptsTheNumberOut(): void
    {
        $this->guestAt(self::TUNDES);
        $this->turnOn('Tunde', self::TUNDES);
        $this->receipt($this->textAt('2027-03-06T12:50:00Z'));

        $this->write('See you there', id: 'wamid.hello');
        $this->stop();

        self::assertSame([0, 0], [$this->rowsIn('inbound_messages'), $this->rowsIn('whatsapp_identities')]);
        self::assertNotNull(self::service(GuestSuppressions::class)->since($this->organisation->getId(), GuestChannel::WhatsApp, self::TUNDES));
    }

    private function guestAt(string $number): void
    {
        $answer = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => 'Tunde Bello', 'companions' => []]);
        self::assertSame(201, $this->statusCode(), $this->raw());
        $guest = self::em()->find(Guest::class, Type\shape(['id' => Type\string()], true)->coerce($answer['guest'] ?? null)['id']) ?? self::fail('no guest');
        $guest->setMobile($number);
        self::em()->flush();
    }

    private function guestMessage(string $messageId, string $sentAt): void
    {
        self::service(Connection::class)->executeStatement(
            <<<'SQL'
                WITH s AS (
                    INSERT INTO scheduled_notifications (id, type, cancellation_key, source_id, trigger, due_at, audience, payload, priority, status, created_at)
                    VALUES (gen_random_uuid(), 'guest.message', :provider, :provider, '{}', :sent, '{}', '{}', 0, 'fanned_out', :sent)
                    RETURNING id
                )
                INSERT INTO notification_deliveries (id, scheduled_notification_id, type, source_id, recipient_kind, recipient_id, channel, priority, status, due_at, next_attempt_at, attempts, created_at, address, provider_message_id, finished_at)
                SELECT gen_random_uuid(), s.id, 'guest.message', :provider, 'guest', g.id, 'whatsapp', 0, 'sent', :sent, :sent, 1, :sent, g.mobile, :provider, :sent
                FROM s, guests g WHERE g.mobile = :number
                SQL,
            ['provider' => $messageId, 'sent' => $sentAt, 'number' => self::TUNDES],
        );
    }

    private function turnOn(string $owner, string $number): string
    {
        $token = $this->tokenFor($owner);
        $this->post('/api/cue-links/texts/code', ['token' => $token, 'number' => $number, 'countryCode' => 'NG', 'locale' => 'en']);
        self::assertSame(204, $this->statusCode(), $this->raw());
        $this->post('/api/cue-links/texts/verify', ['token' => $token, 'code' => $this->codeTo($number)]);
        self::assertSame(204, $this->statusCode(), $this->raw());

        return $token;
    }

    /** @return string the id of the last message that went */
    private function textAt(string $moment): string
    {
        $before = Iter\count(self::service(RecordingWhatsAppSender::class)->templates);
        $this->runAt($moment);
        $sent = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount($before + 1, $sent);

        return $sent[$before]['id'];
    }

    private function runAt(string $moment): void
    {
        self::mockTime(new DateTimeImmutable($moment));
        self::service(CueTextRun::class)->run();
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }
    }

    /** @param array<string, mixed> $changed */
    private function receipt(string $messageId, string $userId = self::ID, string $number = self::TUNDES, string $status = 'delivered', string $through = 'development', array $changed = []): void
    {
        $this->webhook(['statuses' => [[
            'id' => $messageId,
            'status' => $status,
            'recipient_id' => Str\trim_left($number, '+'),
            'recipient_user_id' => $userId,
            ...$changed,
        ]]], $through);
    }

    private function stop(string $word = 'STOP', string $userId = self::ID, string $id = 'wamid.stop', string $through = 'development', ?DateTimeImmutable $at = null): void
    {
        $this->write($word, $userId, $id, $through, $at);
    }

    private function write(string $body, string $userId = self::ID, string $id = 'wamid.in', string $through = 'development', ?DateTimeImmutable $at = null): void
    {
        $at ??= self::service(ClockInterface::class)->now();
        $this->webhook(['messages' => [['from_user_id' => $userId, 'id' => $id, 'timestamp' => (string) $at->getTimestamp(), 'type' => 'text', 'text' => ['body' => $body]]]], $through);
    }

    /** @param array<string, mixed> $value */
    private function webhook(array $value, string $through = 'development', string $signedWith = 'development-app-secret', int $status = 200): void
    {
        $body = Json\encode(['object' => 'whatsapp_business_account', 'entry' => [['id' => '1', 'changes' => [['field' => 'messages', 'value' => ['messaging_product' => 'whatsapp', 'metadata' => ['phone_number_id' => $through], ...$value]]]]]]);
        $this->client->request('POST', '/api/webhooks/whatsapp', server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_X_HUB_SIGNATURE_256' => 'sha256=' . \hash_hmac('sha256', $body, $signedWith),
        ], content: $body);
        self::assertSame($status, $this->statusCode(), $this->raw());
        self::em()->clear();
    }

    /** @return list<array{from: string, userId: string, text: string}> */
    private function replies(): array
    {
        return self::service(RecordingWhatsAppSender::class)->repliesToUserIds;
    }

    private function words(string $locale): string
    {
        return self::service(TranslatorInterface::class)->trans('whatsapp.unmatched_stop', locale: $locale);
    }

    /** @return list<array{mixed, mixed}> the number and the ID of each link in force */
    private function links(): array
    {
        return Vec\map(
            self::service(Connection::class)->fetchAllAssociative('SELECT n.number, i.user_id FROM cue_text_whatsapp_ids i JOIN cue_text_numbers n ON n.id = i.number_id WHERE i.user_id IS NOT NULL ORDER BY n.number'),
            static fn (array $row): array => [$row['number'], $row['user_id']],
        );
    }

    /** @return list<mixed> */
    private function numbers(): array
    {
        return self::service(Connection::class)->fetchFirstColumn('SELECT number FROM cue_text_numbers ORDER BY number');
    }

    private function correction(): mixed
    {
        return self::service(Connection::class)->fetchOne("SELECT status FROM notification_deliveries WHERE type = 'run_of_show.cue_later'");
    }

    private function holds(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM usage_reservations WHERE released_at IS NULL AND (included_held > 0 OR credit_units_held > 0)'));
    }

    private function rowsIn(string $table): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM ' . $table));
    }

    private function setCredits(int $credits): void
    {
        self::service(Connection::class)->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    /** @return array<string, mixed> */
    private function texts(#[SensitiveParameter] string $token): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce($this->post('/api/cue-links/page', ['token' => $token])['texts'] ?? null);
    }

    private function item(string $title, string $time, string $owner): void
    {
        $answer = $this->as('POST', '/api/events/' . $this->eventId . '/schedule/items', ['title' => $title, 'startsAt' => '2027-03-06T' . $time, 'lengthMinutes' => 30, 'ownerName' => $owner]);
        self::assertSame(201, $this->statusCode(), $this->raw());
        $this->items[$title] = Type\string()->coerce($answer['itemId'] ?? null);
    }

    private function moveWelcome(string $time): void
    {
        $version = Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT version FROM schedule_items WHERE id = ?', [$this->items['Welcome']]));
        $this->as('PUT', '/api/events/' . $this->eventId . '/schedule/items/' . $this->items['Welcome'], ['title' => 'Welcome', 'startsAt' => '2027-03-06T' . $time, 'lengthMinutes' => 30, 'ownerName' => 'Tunde'], ['HTTP_IF_MATCH' => '"' . $version . '"']);
        self::assertSame(200, $this->statusCode(), $this->raw());
    }

    private function tokenFor(string $owner): string
    {
        $links = Type\vec(Type\shape(['owner' => Type\string(), 'token' => Type\string()], true))->coerce($this->as('GET', '/api/events/' . $this->eventId . '/cue-links')['links'] ?? null);

        return (Iter\search($links, static fn (array $link): bool => $owner === $link['owner']) ?? self::fail('no link for ' . $owner))['token'];
    }

    private function live(): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => 'Owambe', 'type' => 'wedding', 'startsAt' => '2027-03-06T14:00', 'endsAt' => '2027-03-07T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN']);
        self::assertSame(201, $this->statusCode(), $this->raw());
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), $this->raw());

        return $id;
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function post(string $path, array $body): array
    {
        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json'], content: Json\encode($body));

        return $this->last();
    }

    /**
     * @param array<string, mixed>|null $body
     * @param array<string, string>     $headers
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null, array $headers = []): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
        ] + $headers, content: null === $body ? null : Json\encode($body));

        return $this->last();
    }

    /** @return array<string, mixed> */
    private function last(): array
    {
        $raw = $this->raw();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function raw(): string
    {
        return (string) $this->client->getResponse()->getContent();
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
