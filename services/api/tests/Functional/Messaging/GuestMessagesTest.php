<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Deletion\Pruner;
use App\Domain\Billing\Contract\ContractTerms;
use App\Domain\Billing\Credits\IncludedCredits;
use App\Domain\Billing\Credits\PackPayments;
use App\Domain\Billing\Meter\Command\ReleaseExpiredReservationsCommand;
use App\Domain\Billing\Meter\Model\MeteredUse;
use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Billing\Model\ChangedBy;
use App\Domain\Billing\SubscriptionChanger;
use App\Domain\Messaging\Backoff;
use App\Domain\Messaging\EmailSuppressions;
use App\Domain\Messaging\GuestMessages\GuestMessageAttempts;
use App\Domain\Messaging\GuestMessages\GuestMessageCounts;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\Sms\EventSmsDestinations;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Domain\User\Verification\VerificationCodeIssuer;
use App\Entity\Contract;
use App\Entity\CreditPackPurchase;
use App\Entity\EmailAddress;
use App\Entity\Event;
use App\Entity\Guest;
use App\Entity\Membership;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\Subscription;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\GuestChannel;
use App\Enum\GuestSuppressionReason;
use App\Enum\KeyedAction;
use App\Enum\MailEventKind;
use App\Enum\MailProviderReport;
use App\Enum\MembershipStatus;
use App\Enum\NotificationAudienceKind;
use App\Enum\PaymentTerms;
use App\Enum\Permission;
use App\Enum\Plan;
use App\Enum\SeededRole;
use App\Enum\SubscriptionSource;
use App\Enum\TextPayer;
use App\Enum\UsageKind;
use App\Http\ClosedAttempts;
use App\Integrations\Twilio\TwilioSignature;
use App\Repository\SubscriptionRepository;
use App\Tests\ApiTestCase;
use App\Tests\Double\AnsweringTextMessageSender;
use App\Tests\Double\Billing\ScriptedSmsPriceList;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Double\Messaging\RecordingHub;
use App\Tests\Double\WithholdingMembershipDirectory;
use App\Tests\Traits\OnboardsAccounts;
use App\Tests\Traits\PutsPeopleOnEvents;
use App\Tests\Traits\RefundsCreditPacks;
use App\Tests\Traits\ReportsMail;
use Closure;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Doctrine\DBAL\DriverManager;
use Doctrine\DBAL\Exception\DriverException;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\NullOutput;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mercure\Update;
use Symfony\Contracts\Translation\TranslatorInterface;

final class GuestMessagesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;
    use RefundsCreditPacks;
    use ReportsMail;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private const array COUNTDOWN_BODY = ['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['email'], 'goes' => 'countdown'];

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
        $this->setCredits(100000);
        $this->eventId = $this->live("Amara & Tobi's wedding");
    }

    #[Test]
    public function sendQueuesAnEmailForEachGuestWithAnAddressAndRecordsTheRestNotSent(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test', ['Ada Nwosu']);
        $this->add('Kemi Bello', null);

        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.']);

        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::assertSame(['email' => 1], $sent['queued']);
        self::assertSame(['email' => 1], $sent['notSent']);
        self::assertSame([['Emeka Nwosu', 'queued', null], ['Kemi Bello', 'not_sent', 'no_address']], $this->states(Type\string()->coerce($sent['id'])));
    }

    #[Test]
    public function aChannelItDoesNotKnowIsRefusedByName(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $sent = $this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => ['email', 'telegram']]);

        self::assertSame(422, $this->statusCode(), Json\encode($sent));
        self::assertSame(['channels'], $this->paths($sent['violations'] ?? null));
        self::assertStringContainsString('“telegram” is not a way to tell guests. Use email, sms or whatsapp.', Json\encode($sent));
        self::assertStringContainsString('"code":"channel_unknown"', Json\encode($sent));
        self::assertSame(0, $this->messageCount());
    }

    #[Test]
    public function aLostAnswerIsRecoveredFromItsKeyWithNothingSentAgain(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $sent = $this->as($this->owner, 'POST', $this->messages(), self::COUNTDOWN_BODY, 'key-lost');
        self::assertSame(202, $this->statusCode(), Json\encode($sent));

        $counting = $this->attempt($this->owner, 'key-lost');
        self::assertSame(200, $this->statusCode(), Json\encode($counting));
        self::assertSame('accepted', $counting['state']);
        self::assertSame($sent['message'], $counting['message']);

        self::mockTime(new DateTimeImmutable('2026-11-21T13:21:00+00:00'));
        $this->work();
        $gone = $this->attempt($this->owner, 'key-lost');
        self::assertSame('accepted', $gone['state']);
        self::assertSame([$sent['id'], 'sent'], [Type\dict(Type\string(), Type\mixed())->coerce($gone['message'])['id'], Type\dict(Type\string(), Type\mixed())->coerce($gone['message'])['state']]);
        self::assertSame(1, $this->messageCount());
        self::assertCount(1, $this->toGuests());
    }

    #[Test]
    public function aSendNotFoundYetStaysUnknownAndIsStillAcceptedLater(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        self::mockTime(new DateTimeImmutable('2026-11-21T13:21:59+00:00'));

        self::assertSame(['state' => 'unknown'], $this->attempt($this->owner, 'key-late'));

        $sent = $this->as($this->owner, 'POST', $this->messages(), self::COUNTDOWN_BODY, 'key-late');
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::mockTime(new DateTimeImmutable('2026-11-21T14:00:00+00:00'));
        self::assertSame('accepted', $this->attempt($this->owner, 'key-late')['state']);
    }

    #[Test]
    public function aSendSaidNeverAcceptedIsRefusedWhenItArrivesAfterAll(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        self::mockTime(new DateTimeImmutable('2026-11-21T13:22:00+00:00'));

        self::assertSame(['state' => 'refused'], $this->attempt($this->owner, 'key-never'));
        self::assertSame(['state' => 'refused'], $this->attempt($this->owner, 'key-never'));

        foreach ([self::COUNTDOWN_BODY, ['goes' => 'now'] + self::COUNTDOWN_BODY] as $body) {
            $late = $this->as($this->owner, 'POST', $this->messages(), $body, 'key-never');
            self::assertSame(409, $this->statusCode(), Json\encode($late));
        }
        self::assertSame(0, $this->messageCount());

        $this->as($this->owner, 'POST', $this->messages(), self::COUNTDOWN_BODY, 'key-again');
        self::assertSame(202, $this->statusCode());
        self::assertSame(1, $this->messageCount());
    }

    /** Another connection stands for the other request, caught between its check and its commit. */
    #[Test]
    public function aSendAndACloseOfTheSameAttemptWaitForEachOther(): void
    {
        $event = self::em()->find(Event::class, $this->eventId);
        self::assertNotNull($event);
        $attempts = self::service(GuestMessageAttempts::class);
        $connection = self::em()->getConnection();
        $pressedAt = new DateTimeImmutable('2026-11-21T13:00:00+00:00');
        $send = fn (string $key) => $connection->transactional(fn () => $attempts->requireOpen($event, $this->owner, $key));
        $close = fn (string $key): bool => $attempts->close($event, $this->owner, $key, $pressedAt);

        $elsewhere = DriverManager::getConnection($connection->getParams());
        $elsewhere->beginTransaction();
        $elsewhere->executeStatement('SELECT pg_advisory_xact_lock(hashtextextended(:hold, 0))', ['hold' => ClosedAttempts::lockFor(KeyedAction::GuestMessage, $event, $this->owner, 'key-raced')]);
        $connection->executeStatement("SET lock_timeout = '500ms'");

        try {
            self::assertTrue($this->waitsOut(static fn () => $send('key-raced')), 'a send waits for the close');
            self::assertTrue($this->waitsOut(static fn () => $close('key-raced')), 'a close waits for the send');
            self::assertFalse($this->waitsOut(static fn () => $send('key-other')), 'another attempt is not held up');
            self::assertFalse($this->waitsOut(static fn () => $close('key-other')), 'nor is its close');
        } finally {
            $elsewhere->rollBack();
            $elsewhere->close();
            $connection->executeStatement('SET lock_timeout = 0');
        }
    }

    #[Test]
    public function anAttemptIsKnownOnlyToWhoeverSentItAndOnlyWhileTheyMayWrite(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $host = $this->member('host@ire.events', EventRole::CanEdit);
        $sent = $this->as($this->owner, 'POST', $this->messages(), self::COUNTDOWN_BODY, 'key-mine');
        self::assertSame(202, $this->statusCode(), Json\encode($sent));

        self::assertSame(['state' => 'unknown'], $this->attempt($host, 'key-mine'));
        self::assertSame(['key-mine'], $this->attemptsListed($this->owner));
        self::assertSame([null], $this->attemptsListed($host));

        $stranger = $this->account('stranger@example.test');
        $refused = $this->attempt($stranger, 'key-mine');
        self::assertContains($this->statusCode(), [403, 404]);
        self::assertArrayNotHasKey('message', $refused);
    }

    #[Test]
    public function anAttemptNeedsAKeyAndTheTimeItWasPressed(): void
    {
        $this->attempt($this->owner, ' ');
        self::assertSame(400, $this->statusCode());
        $this->as($this->owner, 'POST', $this->messages() . '/attempts', ['key' => 'key-mine', 'pressedAt' => 'yesterday']);
        self::assertSame(400, $this->statusCode());
    }

    #[Test]
    public function aKeyReusedWithAnotherChannelListIsRefused(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $body = ['audience' => 'all', 'message' => 'Hello', 'channels' => ['email']];

        $this->as($this->owner, 'POST', $this->messages(), $body, 'key-channels');
        self::assertSame(202, $this->statusCode());

        $refused = $this->as($this->owner, 'POST', $this->messages(), ['channels' => ['email', 'sms']] + $body, 'key-channels');

        self::assertSame(422, $this->statusCode(), Json\encode($refused));
        self::assertSame('https://soirely.com/errors/idempotency_key_reused', $refused['type'] ?? null);
        self::assertSame(1, $this->messageCount());
    }

    #[Test]
    public function nothingTickedSendsNoDeliveriesAndIsNotRefused(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $sent = $this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => []]);

        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::assertSame([], $sent['queued']);
        self::assertStringContainsString('"queued":{}', (string) $this->client->getResponse()->getContent());
        self::assertStringContainsString('"notSent":{}', (string) $this->client->getResponse()->getContent());
        self::assertSame([], $this->states(Type\string()->coerce($sent['id'])));
        self::assertSame(1, $this->messageCount());
    }

    #[Test]
    public function theCheckCountsTextsBesideEmailAndNamesWhoTheyCantReach(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', 'kemi@example.test');
        $this->changeMobile($emeka, '+2348031234567');

        $check = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => ['email', 'sms']]);

        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame(2, $check['people']);
        self::assertSame(2, $check['toldByEmail']);
        self::assertSame(1, $check['toldByTexts']);
        self::assertSame([['name' => 'Kemi Bello', 'reason' => 'no_address']], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($check['cantBeToldByTexts']), static fn (array $row): array => ['name' => $row['name'], 'reason' => $row['reason']]));

        $smsOnly = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => ['sms']]);

        self::assertSame(0, $smsOnly['toldByEmail']);
        self::assertSame(['Kemi Bello'], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($smsOnly['cantBeTold']), static fn (array $row): mixed => $row['name']));
    }

    #[Test]
    public function closedDestinationsAreSkippedAndAnOptOutTakesPrecedence(): void
    {
        $this->closedSmsDestinations('NG, US');
        $this->changeMobile($this->add('Ryan Cole', null), '+12025550123');
        $this->changeMobile($this->add('Tola Adeyemi', 'tola@example.test'), '+2348031234567');
        $this->changeMobile($this->add('Grace Mensah', null), '+2348039876543');
        $this->changeMobile($this->add('Liam Shaw', null), '+447400123456');
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Texts, '+2348039876543', GuestSuppressionReason::OptedOut);

        $check = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => ['email', 'sms']]);
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame(1, $check['toldByEmail']);
        self::assertSame(1, $check['toldByTexts']);
        $blocked = Dict\from_entries(Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($check['cantBeToldByTexts']), static fn (array $row): array => [Type\string()->coerce($row['name']), [$row['reason'], $row['country'] ?? null]]));
        self::assertSame(['sms_destination_unavailable', 'US'], $blocked['Ryan Cole']);
        self::assertSame(['sms_destination_unavailable', 'NG'], $blocked['Tola Adeyemi']);
        self::assertSame(['opted_out', null], $blocked['Grace Mensah']);

        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['email', 'sms']]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::assertSame(['email' => 1, 'sms' => 1], $sent['queued']);
        $this->work();

        $texts = self::service(RecordingTextMessageSender::class)->sent;
        self::assertSame(['+447400123456'], Vec\map($texts, static fn (array $text): string => $text['to']));
    }

    #[Test]
    public function closingTheUsStillLetsANewMessageTextCanada(): void
    {
        $this->textedGuests(['Ryan Cole' => '+12025550123', 'Liam Shaw' => '+14165550123']);
        $this->closedSmsDestinations(' us, ');
        self::service(ScriptedSmsPriceList::class)->prices['CA'] = 60_000;
        self::mockTime(new DateTimeImmutable('2026-11-21T15:20:00+00:00'));

        $body = ['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']];
        $check = $this->as($this->owner, 'POST', $this->messages() . '/check', $body);
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame(1, $check['toldByTexts'], Json\encode($check));
        self::assertSame([['Ryan Cole', 'sms_destination_unavailable', 'US']], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($check['cantBeToldByTexts']), static fn (array $row): array => [$row['name'], $row['reason'], $row['country']]));

        $sent = $this->send($body);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::assertSame(['sms' => 1], $sent['queued']);
        $this->work();

        self::assertSame(['+14165550123'], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $text): string => $text['to']));
    }

    #[Test]
    public function aMessageStillGoesToEveryPageWhenEverySmsDestinationIsClosed(): void
    {
        $guests = $this->textedGuests(['Tola Adeyemi' => '+2348031234567', 'Ryan Cole' => '+12025550123']);
        $this->closedSmsDestinations('NG,US');
        $body = ['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']];

        $check = $this->as($this->owner, 'POST', $this->messages() . '/check', $body);
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame(0, $check['toldByTexts']);
        self::assertCount(2, Type\vec(Type\mixed())->coerce($check['cantBeTold']));

        $sent = $this->send($body);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::assertSame(['sms' => 0], $sent['queued']);
        $id = Type\string()->coerce($sent['id']);
        $this->work();

        foreach ($guests as $guest) {
            self::assertSame([[$id, null]], $this->pageMessageLinks($guest));
        }
        self::assertSame(0, $this->attempts($id));
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function closingTheDestinationAfterTheRecoveryCheckRefusesSendBySms(): void
    {
        $guest = $this->add('Tola Adeyemi', null);
        $this->changeMobile($guest, '+2348031234567');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.'])['id']);
        $path = $this->messages() . '/' . $id . '/try-sms/' . $guest;
        $check = $this->as($this->owner, 'POST', $path . '/check');
        self::assertSame([200, 1], [$this->statusCode(), $check['toldByTexts']], Json\encode($check));
        $before = $this->deliveries($id);
        $credits = $this->creditsFree();

        $this->closedSmsDestinations('NG');
        $refused = $this->as($this->owner, 'POST', $path, ['rates' => $check['rates']]);

        self::assertSame([409, 'sms_destination_unavailable', 'NG'], [$this->statusCode(), $refused['reason'], $refused['country']], Json\encode($refused));
        $this->work();
        self::assertSame($before, $this->deliveries($id));
        self::assertSame(0, $this->attempts($id));
        self::assertSame($credits, $this->creditsFree());
    }

    #[Test]
    public function aDestinationClosedAtHandOffIsSkippedAndReopeningOnlyOffersRecovery(): void
    {
        $guest = $this->add('Tola Adeyemi', null);
        $this->changeMobile($guest, '+2348031234567');
        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $id = Type\string()->coerce($sent['id']);
        $credits = $this->creditsFree();
        $hold = self::service(UsageMeter::class)->reserve($this->organisation->getId(), new MeteredUse(UsageKind::Sms, 3, 'NG'));
        self::em()->getConnection()->executeStatement(
            "UPDATE notification_deliveries SET usage_reservation_id = ? WHERE source_id = ? AND channel = 'sms'",
            [$hold->reservationId->toRfc4122(), $id],
        );
        self::assertGreaterThan(0, $hold->credits());
        self::assertSame($credits - $hold->credits(), $this->creditsFree());

        $this->closedSmsDestinations('NG');
        $this->work();

        self::assertSame($credits, $this->creditsFree());

        self::assertSame([['Tola Adeyemi', 'not_sent', 'sms_destination_unavailable']], $this->states($id));
        self::assertSame(0, $this->attempts($id));
        self::assertTrue($this->deliveries($id)[0]['lacksEmail'] ?? false);
        self::assertSame([], $this->shown($id)['textable']);

        $this->closedSmsDestinations('');
        $this->work();

        self::assertSame([['Tola Adeyemi', 'not_sent', 'sms_destination_unavailable']], $this->states($id));
        self::assertSame([$guest], $this->shown($id)['textable']);
        self::assertSame(0, $this->attempts($id));
        self::assertSame(100000, $this->creditsFree());
    }

    private function closedSmsDestinations(string $countries): void
    {
        self::$kernel?->shutdown();
        self::$kernel?->boot();
        self::getContainer()->set(EventSmsDestinations::class, new EventSmsDestinations($countries));
    }

    #[Test]
    public function textsGoFromTheSenderOfEachNumbersCountryAndOnlyTheFirstCarriesTheStopLine(): void
    {
        $emeka = $this->add('Emeka Nwosu', null);
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($emeka, '+2348031234567');
        $this->changeMobile($oliver, '+447700900123');
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:00+00:00'));

        $first = $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']]);
        self::assertSame(202, $this->statusCode(), Json\encode($first));
        self::assertSame(['sms' => 2], $first['queued']);
        $this->work();
        $this->send(['audience' => 'all', 'message' => 'Dinner is at eight now.', 'channels' => ['sms']]);
        $this->work();

        $texts = self::service(RecordingTextMessageSender::class)->sent;
        self::assertCount(4, $texts);
        $byNumber = [];

        foreach ($texts as $text) {
            $byNumber[$text['to']][] = $text;
        }

        self::assertSame('Soirely', $byNumber['+2348031234567'][0]['from']);
        self::assertSame('+447700900999', $byNumber['+447700900123'][0]['from']);
        self::assertStringContainsString("\nStop texts: ", $byNumber['+2348031234567'][0]['body']);
        self::assertStringNotContainsString('Reply STOP', $byNumber['+2348031234567'][0]['body']);
        self::assertStringEndsWith("\nReply STOP to opt out.", $byNumber['+447700900123'][0]['body']);
        self::assertStringNotContainsString(
            'STOP',
            $byNumber['+2348031234567'][1]['body'] . $byNumber['+447700900123'][1]['body'],
        );
        self::assertStringStartsWith('Funmi Adeyemi:', $byNumber['+447700900123'][0]['body']);
    }

    /** @return iterable<string, array{string, string, string, string}> */
    public static function contractsOfANewOrganisation(): iterable
    {
        yield 'started today, before the organisation was made' => ['2026-11-21', '2027-11-20', 'enterprise', '2026-11-20 23:00:00'];
        yield 'started 12 days before the organisation was made' => ['2026-11-09', '2027-11-08', 'enterprise', '2026-11-08 23:00:00'];
        yield 'ended the day before the organisation was made' => ['2026-11-09', '2026-11-20', 'free', '2026-11-20 23:00:00'];
    }

    #[Test]
    #[DataProvider('contractsOfANewOrganisation')]
    public function aTextFromANewOrganisationWithABackdatedContractFollowsTheProviderAndIsChargedOnce(string $startsOn, string $endsOn, string $plan, string $periodStart): void
    {
        $this->contracted($startsOn, $endsOn);
        self::assertSame($plan, self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId())->getPlan()->value);
        [$oliver] = $this->textedGuests(['Oliver Grant' => '+447700900123']);
        $this->setCredits(100);
        $cost = $this->textCost($oliver, 9);

        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner.', 'channels' => ['sms']])['id']);
        $this->work();
        self::assertSame([['Oliver Grant', 'sent', null]], $this->states($id));

        $this->reportText($id, 'delivered');
        $this->reportText($id, 'delivered');
        $this->work();

        self::assertSame([['Oliver Grant', 'delivered', null]], $this->states($id));
        self::assertCount(1, self::service(RecordingTextMessageSender::class)->sent);
        $connection = self::service(Connection::class);
        self::assertSame([['credits_taken' => $cost, 'period_start' => $periodStart]], $connection->fetchAllAssociative("SELECT credits_taken, period_start FROM usage_records WHERE kind = 'sms'"));
        self::assertSame(
            ['credit_balance' => 100 - $cost, 'credits_held' => 0],
            $connection->fetchAssociative('SELECT credit_balance, credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)', [$this->organisation->getId()->toRfc4122()]),
        );
        self::assertSame(0, $connection->fetchOne('SELECT COALESCE(SUM(included_held + credit_units_held), 0)::int FROM usage_reservations'));
    }

    /** @return iterable<string, array{int, string, ?string}> */
    public static function finalRefusals(): iterable
    {
        yield 'a code with no words' => [400, '{"code":21211,"status":400}', '21211'];
        yield 'no code in the body' => [403, 'Forbidden', null];
        yield 'destination unavailable' => [400, '{"code":21408,"status":400}', '21408'];
    }

    #[Test]
    #[DataProvider('finalRefusals')]
    public function aTextTwilioRefusesForGoodReadsFailedAtOnceAndUsesNoCredits(int $status, string $body, ?string $code): void
    {
        $this->changeMobile($this->add('Oliver Grant', null), '+447400123456');
        $this->answerTextsWith(new MockResponse($body, ['http_code' => $status]));

        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();

        $reason = '21408' === $code ? 'sms_destination_unavailable' : 'no_reason_given';
        self::assertSame([['Oliver Grant', 'bounced', $reason]], $this->states($id));
        $delivery = $this->deliveries($id)[0];
        self::assertSame($code, $delivery['code']);
        if ('21408' === $code) {
            self::assertSame('GB', $delivery['country']);
        }
        $this->work();
        self::assertSame(1, $this->attempts($id));
        self::assertSame(100000, $this->creditsFree());
    }

    /** @return iterable<string, array{array{http_code?: int, error?: string}, string}> */
    public static function passingRefusals(): iterable
    {
        yield 'too many requests' => [['http_code' => 429], '{"code":20429,"status":429}'];
        yield 'a fault at the provider' => [['http_code' => 503], ''];
        yield 'no answer' => [['error' => 'Idle timeout reached'], ''];
    }

    /** @param array{http_code?: int, error?: string} $answer */
    #[Test]
    #[DataProvider('passingRefusals')]
    public function aTextWithNoFinalAnswerIsTriedAgainAndThenReadsFailedWithNoCode(array $answer, string $body): void
    {
        $this->changeMobile($this->add('Oliver Grant', null), '+447700900123');
        $this->answerTextsWith(...Vec\map(Vec\range(1, Backoff::ATTEMPTS), static fn (): MockResponse => new MockResponse($body, $answer)));

        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();

        self::assertSame([['Oliver Grant', 'queued', null]], $this->states($id));

        foreach (Vec\range(2, Backoff::ATTEMPTS) as $attempt) {
            self::mockTime(new DateTimeImmutable('2026-11-21T13:20:00+00:00')->modify(Str\format('+%d hours', $attempt - 1)));
            $this->work();
        }

        self::assertSame([['Oliver Grant', 'bounced', 'no_reason_given']], $this->states($id));
        self::assertNull($this->deliveries($id)[0]['code']);
        self::assertSame(Backoff::ATTEMPTS, $this->attempts($id));
        self::assertSame(100000, $this->creditsFree());
    }

    #[Test]
    public function aTextDueAtNightWaitsUntilNineInTheRecipientsTime(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        self::mockTime(new DateTimeImmutable('2026-11-21T23:00:00+00:00'));

        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']]);
        self::assertSame(['sms' => 1], $sent['queued']);
        $this->work();
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);

        self::mockTime(new DateTimeImmutable('2026-11-22T09:00:00+00:00'));
        $this->work();
        self::assertCount(1, self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function twoTextsHeldForTheNightCarryTheStopLineOnlyOnTheFirst(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        self::mockTime(new DateTimeImmutable('2026-11-21T21:00:00+00:00'));
        $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']]);
        self::mockTime(new DateTimeImmutable('2026-11-21T22:00:00+00:00'));
        $this->send(['audience' => 'all', 'message' => 'Dinner is at eight now.', 'channels' => ['sms']]);
        $this->work();
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);

        self::mockTime(new DateTimeImmutable('2026-11-22T09:00:00+00:00'));
        $this->work();

        $texts = self::service(RecordingTextMessageSender::class)->sent;
        self::assertCount(2, $texts);
        self::assertSame(1, \substr_count($texts[0]['body'] . $texts[1]['body'], 'Reply STOP to opt out.'));
    }

    #[Test]
    public function theCheckSaysHowManyTextsWaitForTheMorning(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $emeka = $this->add('Emeka Nwosu', null);
        $this->add('Kemi Bello', null);
        $this->changeMobile($oliver, '+447700900123');
        $this->changeMobile($emeka, '+2348031234567');

        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $night = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => ['sms']]);
        self::assertSame(2, $night['textsWaiting'], Json\encode($night));

        self::mockTime(new DateTimeImmutable('2026-11-21T13:30:00+00:00'));
        $day = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => ['sms']]);
        self::assertSame(0, $day['textsWaiting']);

        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $emailOnly = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all']);
        self::assertSame(0, $emailOnly['textsWaiting']);
    }

    #[Test]
    public function theCheckSaysWhatTextsCostInCreditsAndWhatIsLeft(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($emeka, '+2348031234567');
        $this->changeMobile($oliver, '+447700900123');
        $this->setCredits(1000);
        $cost = Type\int()->coerce($this->smsPreview($emeka)['parts']) * 62 + Type\int()->coerce($this->smsPreview($oliver)['parts']) * 9;

        $texts = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => ['email', 'sms']]);

        self::assertSame(['used' => $cost, 'after' => 1000 - $cost], $texts['credits'], Json\encode($texts));
        self::assertSame(0, $texts['textsHeld']);

        $emailOnly = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all']);
        self::assertSame(['used' => 0, 'after' => 1000], $emailOnly['credits']);

        $nothing = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => []]);
        self::assertNull($nothing['credits']);
    }

    #[Test]
    public function aSendWhoseCreditsCoverSomeTextsHoldsTheRestAndSendsThemInOrderOnceCreditsReturn(): void
    {
        $first = $this->add('Emeka Nwosu', null);
        $second = $this->add('Ngozi Eze', null);
        $this->changeMobile($first, '+2348031234567');
        $this->changeMobile($second, '+2348037654321');
        $this->setCredits(Type\int()->coerce($this->smsPreview($first)['parts']) * 62);

        $check = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => ['sms']]);
        self::assertSame(1, $check['textsHeld'], Json\encode($check));

        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $id = Type\string()->coerce($sent['id']);
        $this->work();

        self::assertCount(1, self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame(['Emeka Nwosu', 'Ngozi Eze'], Vec\map($this->deliveries($id), static fn (array $row): mixed => $row['name']));
        self::assertSame([['Emeka Nwosu', 'sent', null], ['Ngozi Eze', 'queued', null]], $this->states($id));
        self::assertSame([null, 'credits'], Vec\map($this->deliveries($id), static fn (array $row): mixed => $row['held']));

        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-21T13:21:30+00:00'));
        $this->work();

        self::assertCount(2, self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame([['Emeka Nwosu', 'sent', null], ['Ngozi Eze', 'sent', null]], $this->states($id));
    }

    #[Test]
    public function textsHeldForCreditsGoInTheOrderHeldAsSoonAsAPaidPlanStarts(): void
    {
        $this->textedGuests(['Emeka Nwosu' => '+2348031234567', 'Ngozi Eze' => '+2348037654321']);
        $this->setCredits(0);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();
        self::assertSame(['credits', 'credits'], Vec\map($this->deliveries($id), static fn (array $row): mixed => $row['held']));

        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
        self::service(SubscriptionChanger::class)->changePlan(
            $subscription,
            Plan::Enterprise,
            SubscriptionSource::Invoice,
            ChangedBy::staff('Ada at Soirely', 'Signed'),
            static fn () => self::service(IncludedCredits::class)->planStarted($subscription),
        );
        $this->work();

        self::assertSame(['+2348031234567', '+2348037654321'], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $text): string => $text['to']));
        self::assertSame([], $this->waiting());
    }

    #[Test]
    public function aSendTheCreditsPartCoverSendsEachTextTheyStillCoverInTheOrderItsGuestWasAddedAndHoldsTheOneTheyDoNot(): void
    {
        [$nigerian, $british, $portuguese] = $this->textedGuests(['Emeka Nwosu' => '+2348031234567', 'Oliver Grant' => '+447700900123', 'Rita Sousa' => '+351912345678']);
        [$naira, $pound, $euro] = [$this->textCost($nigerian, 62), $this->textCost($british, 9), $this->textCost($portuguese, 8)];
        $this->setCredits($pound + $euro + 10);
        self::assertGreaterThan($pound + $euro + 10, $naira);

        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']]);
        self::assertSame(['sms' => 1, 'whatsapp' => 0, 'guests' => 1], $sent['held'], Json\encode($sent));
        $id = Type\string()->coerce($sent['id']);
        $this->work();

        self::assertSame(['+447700900123', '+351912345678'], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $text): string => $text['to']));
        self::assertSame([['Emeka Nwosu', 'queued', null], ['Oliver Grant', 'sent', null], ['Rita Sousa', 'sent', null]], $this->states($id));
        self::assertSame(10, $this->creditsFree());
        self::assertSame([['Emeka Nwosu', 'sms', $id]], $this->waiting());
    }

    #[Test]
    public function aTextWhoseCreditsARefundTakesBeforeItsHandOffWaitsInItsPlaceAndGoesOnceOthersArrive(): void
    {
        [$emeka] = $this->textedGuests(['Emeka Nwosu' => '+2348031234567', 'Ngozi Eze' => '+2348037654321']);
        $this->setCredits(0);
        $this->pack('txn_1');
        $this->takeBackPackBeforeTheNextHandOff('txn_1');

        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();

        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame([['Emeka Nwosu', 'queued', null], ['Ngozi Eze', 'queued', null]], $this->states($id));
        self::assertSame(['credits', 'credits'], Vec\map($this->deliveries($id), static fn (array $row): mixed => $row['held']));
        self::assertSame(0, $this->creditsFree());

        $this->setCredits($this->textCost($emeka, 62));
        self::mockTime(new DateTimeImmutable('2026-11-21T13:21:30+00:00'));
        $this->work();

        self::assertSame(['+2348031234567'], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $text): string => $text['to']), 'the first added goes first');
        self::assertSame([['Emeka Nwosu', 'sent', null], ['Ngozi Eze', 'queued', null]], $this->states($id));
    }

    #[Test]
    public function aSendWhoseOnlyQueuedTextsWaitForCreditsHasSettled(): void
    {
        [$nigerian, $british] = $this->textedGuests(['Emeka Nwosu' => '+2348031234567', 'Oliver Grant' => '+447700900123']);
        $this->setCredits($this->textCost($british, 9) + 1);
        self::assertGreaterThan($this->textCost($british, 9) + 1, $this->textCost($nigerian, 62));

        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();

        $shown = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->messages() . '/' . $id)['message'] ?? null);
        $listed = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages())['messages']);
        self::assertSame([['Emeka Nwosu', 'queued', null], ['Oliver Grant', 'sent', null]], $this->states($id));
        self::assertSame([false, false, 0, 2], [$shown['sending'], $listed[0]['sending'], $listed[0]['reached'], $listed[0]['deliveries']]);
    }

    #[Test]
    public function theOrderNotThePriceDecidesWhichTextsGo(): void
    {
        [$british, $first, $second] = $this->textedGuests(['Oliver Grant' => '+447700900123', 'Rita Sousa' => '+351912345678', 'Joao Silva' => '+351912345679']);
        [$pound, $euro] = [$this->textCost($british, 9), $this->textCost($first, 8)];
        self::assertSame($euro, $this->textCost($second, 8));
        $this->setCredits($pound + $euro - 1);

        $sent = $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']]);
        self::assertSame(['sms' => 2, 'whatsapp' => 0, 'guests' => 2], $sent['held'], Json\encode($sent));
        $id = Type\string()->coerce($sent['id']);
        $this->work();

        self::assertSame(['+447700900123'], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $text): string => $text['to']));
        self::assertSame([['Rita Sousa', 'sms', $id], ['Joao Silva', 'sms', $id]], $this->waiting());
    }

    #[Test]
    public function creditsThatArriveSendWhatTheyCoverInTheOrderHeldAndLeaveAnEarlierDearerTextFirstInLine(): void
    {
        [$nigerian, $british] = $this->textedGuests(['Emeka Nwosu' => '+2348031234567', 'Oliver Grant' => '+447700900123']);
        $pound = $this->textCost($british, 9);
        self::assertGreaterThan($pound + 32, $this->textCost($nigerian, 62));
        $this->setCredits(0);

        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();
        self::assertSame([['Emeka Nwosu', 'sms', $id], ['Oliver Grant', 'sms', $id]], $this->waiting());

        $subscription = self::em()->getRepository(Subscription::class)->findOneBy(['organisation' => $this->organisation]) ?? self::fail('no subscription');
        self::em()->persist(new CreditPackPurchase('txn_pack', $subscription->getBillingAccount(), $subscription->getOrganisation(), null, $pound + 32, new DateTimeImmutable('2026-11-21T13:20:00+00:00')));
        self::em()->flush();
        self::service(PackPayments::class)->paid('txn_pack', new DateTimeImmutable('2026-11-21T13:20:10+00:00'));
        $this->work();

        self::assertSame(['+447700900123'], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $text): string => $text['to']));
        self::assertSame([['Emeka Nwosu', 'sms', $id]], $this->waiting());
        self::assertSame(32, $this->creditsFree());
    }

    /** qa6's #142083: credits that arrive by any path but a pack still reach the earlier held text first. */
    #[Test]
    public function creditsWrittenStraightToTheBalanceGoToTheEarlierHeldTextWhicheverWasTriedLast(): void
    {
        [$first, $second] = $this->textedGuests(['Rita Sousa' => '+351912345678', 'Joao Silva' => '+351912345679']);
        $euro = $this->textCost($first, 8);
        self::assertSame($euro, $this->textCost($second, 8));
        $this->setCredits(0);

        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:30+00:00'));
        $earlier = Type\string()->coerce($this->send(['audience' => 'chosen', 'guestIds' => [$first], 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();
        self::mockTime(new DateTimeImmutable('2026-11-21T13:21:10+00:00'));
        $later = Type\string()->coerce($this->send(['audience' => 'chosen', 'guestIds' => [$second], 'message' => 'Parking is at the back.', 'channels' => ['sms']])['id']);
        $this->work();
        self::mockTime(new DateTimeImmutable('2026-11-21T13:21:40+00:00'));
        $this->work();

        $this->setCredits($euro);
        self::mockTime(new DateTimeImmutable('2026-11-21T13:22:15+00:00'));
        $this->work();

        self::assertSame(['+351912345678'], Vec\map(self::service(RecordingTextMessageSender::class)->sent, static fn (array $text): string => $text['to']));
        self::assertSame([['Joao Silva', 'sms', $later]], $this->waiting());
        self::assertSame([['Rita Sousa', 'sent', null]], $this->states($earlier));
    }

    #[Test]
    public function aTextHeldForCreditsFor48HoursIsRecordedNotSentTooLate(): void
    {
        $guest = $this->add('Emeka Nwosu', null);
        $this->changeMobile($guest, '+2348031234567');
        $this->setCredits(0);

        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();
        self::assertSame([['Emeka Nwosu', 'queued', null]], $this->states($id));

        self::mockTime(new DateTimeImmutable('2026-11-23T13:25:00+00:00'));
        $this->work();

        self::assertSame([['Emeka Nwosu', 'not_sent', 'too_late']], $this->states($id));
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
    }

    /** sc-127811: a text whose credits were set aside 24 hours before it could go is stopped, its credits come back, and sending it again is a new send. */
    #[Test]
    public function aTextWhoseHoldIsReleasedAfter24HoursIsNotSentAndSendingItAgainWaitsForCredits(): void
    {
        $guest = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($guest, '+2348031234567');
        $this->setCredits(0);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['email', 'sms']])['id']);
        $this->work();

        $this->setCredits(62 * 3);
        $hold = self::service(UsageMeter::class)->reserve($this->organisation->getId(), new MeteredUse(UsageKind::Sms, 3, 'NG'));
        $connection = self::em()->getConnection();
        $connection->executeStatement("UPDATE notification_deliveries SET usage_reservation_id = ? WHERE channel = 'sms' AND status = 'pending'", [$hold->reservationId->toRfc4122()]);
        $free = $this->creditsFree();

        self::mockTime(new DateTimeImmutable('2026-11-22T13:21:00+00:00'));
        self::service(ReleaseExpiredReservationsCommand::class)(new SymfonyStyle(new ArrayInput([]), new NullOutput()));
        $this->work();

        self::assertSame([['Emeka Nwosu', 'sent', null], ['Emeka Nwosu', 'not_sent', 'stopped_after_24h']], $this->states($id));
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame($free + $hold->credits(), $this->creditsFree());
        self::assertSame(62 * 3, $this->creditsFree(), 'the balance is unchanged by the stopped text');

        $this->setCredits(0);
        $again = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();

        self::assertSame([['Emeka Nwosu', 'queued', null]], $this->states($again));
        self::assertSame(['credits'], Vec\map($this->deliveries($again), static fn (array $row): mixed => $row['held']));
    }

    #[Test]
    public function thePreviewCountsTheStopLineWhileATextToTheNumberWaitsAndNoneHasGone(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $before = $this->smsPreview($oliver);
        $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']]);
        $this->work();
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);

        $waiting = $this->smsPreview($oliver);
        self::assertTrue($waiting['firstText']);
        self::assertSame([$before['characters'], $before['parts']], [$waiting['characters'], $waiting['parts']]);
    }

    #[Test]
    public function thePreviewCountsTheTextTheGuestWouldGet(): void
    {
        $emeka = $this->add('Emeka Nwosu', null);
        $oliver = $this->add('Oliver Grant', null);
        $kemi = $this->add('Kemi Bello', 'kemi@example.test');
        $this->changeMobile($emeka, '+2348031234567');
        $this->changeMobile($oliver, '+447700900123');

        $nigerian = $this->smsPreview($emeka);
        $british = $this->smsPreview($oliver);

        self::assertStringContainsString("\nStop texts: ", $nigerian['text']);
        self::assertStringNotContainsString('Reply STOP', $nigerian['text']);
        self::assertStringEndsWith("\nReply STOP to opt out.", $british['text']);
        self::assertTrue($nigerian['firstText']);
        self::assertFalse($nigerian['unicode']);
        self::assertGreaterThan(Str\length($nigerian['text']), $nigerian['characters'], 'The count carries the signed stop link, not the preview\'s "…".');
        self::assertSame(self::partsOf($british['characters']), $british['parts']);
        self::assertSame(self::partsOf($nigerian['characters']), $nigerian['parts']);

        $this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']]);
        $this->work();
        $again = $this->smsPreview($oliver);
        self::assertFalse($again['firstText']);
        self::assertStringNotContainsString('STOP', $again['text']);
        self::assertSame($british['characters'] - Str\length("\nReply STOP to opt out."), $again['characters']);
        self::assertSame(self::partsOf($again['characters']), $again['parts']);

        self::assertSame(200, $this->statusCode());
        $kemiNotices = $this->as($this->owner, 'GET', $this->messages() . '/preview/' . $kemi);
        self::assertSame(['email'], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($kemiNotices['notices']), static fn (array $notice): mixed => $notice['channel']));
    }

    /** GSM-7: 160 characters in one text, 153 in each part of a longer one. */
    private static function partsOf(int $characters): int
    {
        return $characters <= 160 ? 1 : (int) Math\ceil($characters / 153);
    }

    /** @return array<string, mixed> */
    private function smsPreview(string $guestId): array
    {
        $body = $this->as($this->owner, 'GET', $this->messages() . '/preview/' . $guestId);
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        foreach (Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($body['notices']) as $notice) {
            if ('sms' === $notice['channel']) {
                return $notice;
            }
        }

        self::fail('The preview has no text.');
    }

    #[Test]
    public function aTextGoesAtOnceAt23WhileTheEventIsHappeningNow(): void
    {
        $emeka = $this->add('Emeka Nwosu', null);
        $this->changeMobile($emeka, '+2348031234567');

        // 22:00 UTC is 23:00 in Lagos, inside the event (16:00 to 02:00 Lagos time on the day).
        self::mockTime(new DateTimeImmutable('2030-11-14T22:00:00+00:00'));
        $live = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => ['sms']]);
        self::assertSame(1, $live['toldByTexts'], Json\encode($live));
        self::assertSame(0, $live['textsWaiting']);

        $this->send(['audience' => 'all', 'message' => 'The cake is out.', 'channels' => ['sms']]);
        $this->work();
        self::assertCount(1, self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function aTextSentAfterTheEventStartedAndHeldForCreditsIsStillWaitingAMinuteLater(): void
    {
        $emeka = $this->add('Emeka Nwosu', null);
        $this->changeMobile($emeka, '+2348031234567');
        $this->setCredits(0);

        self::mockTime(new DateTimeImmutable('2030-11-14T20:00:00+00:00'));
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'The cake is out.', 'channels' => ['sms']])['id']);
        $this->work();
        self::assertSame([['Emeka Nwosu', 'queued', null]], $this->states($id));

        self::mockTime(new DateTimeImmutable('2030-11-14T20:01:30+00:00'));
        $this->work();

        self::assertSame([['Emeka Nwosu', 'queued', null]], $this->states($id));
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function aTextSentBeforeTheEventStartedAndHeldForCreditsIsRecordedNotSentTooLateOnceItStarts(): void
    {
        $emeka = $this->add('Emeka Nwosu', null);
        $this->changeMobile($emeka, '+2348031234567');
        $this->setCredits(0);

        self::mockTime(new DateTimeImmutable('2030-11-14T14:00:00+00:00'));
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Doors open soon.', 'channels' => ['sms']])['id']);
        $this->work();
        self::assertSame([['Emeka Nwosu', 'queued', null]], $this->states($id));

        self::mockTime(new DateTimeImmutable('2030-11-14T15:01:00+00:00'));
        $this->work();

        self::assertSame([['Emeka Nwosu', 'not_sent', 'too_late']], $this->states($id));
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function theCheckListsOnlyGuestsNoTickedChannelReaches(): void
    {
        $kemi = $this->add('Kemi Bello', null);
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Zed Nobody', null);
        $this->changeMobile($kemi, '+2348031234567');

        $both = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => ['email', 'sms']]);
        self::assertSame(
            [['name' => 'Zed Nobody', 'reasons' => [['channel' => 'email', 'reason' => 'no_address'], ['channel' => 'sms', 'reason' => 'no_address']]]],
            Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($both['cantBeTold']), static fn (array $guest): array => ['name' => $guest['name'], 'reasons' => $guest['reasons']]),
            Json\encode($both),
        );

        $textsOnly = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'channels' => ['sms']]);
        self::assertSame(['Emeka Nwosu', 'Zed Nobody'], Vec\sort(Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($textsOnly['cantBeTold']), static fn (array $guest): mixed => $guest['name'])));
    }

    #[Test]
    public function theCheckCountsWhatSendQueues(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', null);

        $check = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all']);

        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame(2, $check['people']);
        self::assertSame(1, $check['toldByEmail']);
        self::assertSame([['name' => 'Kemi Bello', 'reason' => 'no_address']], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($check['cantBeTold']), static fn (array $row): array => ['name' => $row['name'], 'reason' => $row['reason']]));
        self::assertSame(['email' => 1], $this->send(['audience' => 'all', 'message' => 'Hello'])['queued']);
    }

    #[Test]
    public function theCheckAndSendLeaveStoppedAddressesInTheAudienceWithoutEmailingThem(): void
    {
        $bounced = $this->add('Ada Bello', 'ada@example.test');
        $complained = $this->add('Bisi Eze', 'bisi@example.test');
        $reachable = $this->add('Kemi Ade', 'kemi@example.test');
        $suppressions = self::service(EmailSuppressions::class);
        $suppressions->suppress('ada@example.test', MailProviderReport::Bounced);
        self::service(Connection::class)->executeStatement('UPDATE guests SET email = :email WHERE id = :id', ['email' => '  ADA@example.test ', 'id' => $bounced]);
        self::em()->clear();
        $suppressions->suppress('bisi@example.test', MailProviderReport::Complained);
        $suppressions->suppress('bisi@example.test', MailProviderReport::Bounced);
        $credits = $this->creditsFree();

        $check = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all']);

        self::assertSame([3, 1], [$check['people'], $check['toldByEmail']]);
        $leftOut = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($check['cantBeTold']);
        self::assertSame(
            [['Ada Bello', 'bouncing'], ['Bisi Eze', 'complained']],
            Vec\sort(Vec\map($leftOut, static fn (array $row): array => [$row['name'], $row['reason']])),
        );
        self::assertSame(['used' => 0, 'after' => $credits], $check['credits']);

        $sent = $this->send(['audience' => 'all', 'message' => 'See you soon']);
        self::assertSame(['email' => $check['toldByEmail']], $sent['queued']);
        $id = Type\string()->coerce($sent['id']);
        self::assertSame(
            [['Ada Bello', 'not_sent', 'bouncing'], ['Bisi Eze', 'not_sent', 'complained'], ['Kemi Ade', 'queued', null]],
            Vec\sort($this->states($id)),
        );
        $audience = Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT went_to FROM guest_messages WHERE id = :id', ['id' => $id]));
        self::assertEqualsCanonicalizing([$bounced, $complained, $reachable], Json\decode($audience));

        $this->work();

        self::assertSame(['kemi@example.test'], Vec\map($this->toGuests(), static fn (array $sent): ?string => $sent['recipient']->emailAddress));
        self::assertSame($credits, $this->creditsFree());
    }

    #[Test]
    public function choosingGuestsShowsBothReasonsFromTheEmailStopList(): void
    {
        $this->add('Ada Bello', 'ada@example.test');
        $this->add('Bisi Eze', 'bisi@example.test');
        $suppressions = self::service(EmailSuppressions::class);
        $suppressions->suppress('ada@example.test', MailProviderReport::Bounced);
        $suppressions->suppress('bisi@example.test', MailProviderReport::Complained);

        $guests = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages() . '/guests')['guests']);

        self::assertSame(
            [['Ada Bello', 'bouncing'], ['Bisi Eze', 'complained']],
            Vec\map($guests, static fn (array $guest): array => [$guest['name'], $guest['flag']]),
        );
    }

    #[Test]
    public function aGuestAddressIsCountedAgainOnceItsOwnerVerifiesItByCode(): void
    {
        $this->add('Ada Bello', 'ada@example.test');
        self::service(EmailSuppressions::class)->suppress('ada@example.test', MailProviderReport::Complained);
        $path = $this->messages() . '/check';
        self::assertSame(0, $this->as($this->owner, 'POST', $path, ['audience' => 'all'])['toldByEmail']);

        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $contact = new EmailAddress($owner, 'ada@example.test');
        self::em()->persist($contact);
        $code = self::service(VerificationCodeIssuer::class)->issueFor($contact)->code;
        self::em()->flush();
        $this->as($this->owner, 'POST', '/api/auth/verify/email', ['address' => $contact->getId()->toRfc4122(), 'code' => $code]);
        self::assertSame(200, $this->statusCode(), Json\encode($this->last()));

        self::assertSame(1, $this->as($this->owner, 'POST', $path, ['audience' => 'all'])['toldByEmail']);
    }

    #[Test]
    public function changingAStoppedGuestAddressLetsTheNextSendEmailTheNewAddress(): void
    {
        $guest = $this->add('Ada Bello', 'ada@example.test');
        $suppressions = self::service(EmailSuppressions::class);
        $suppressions->suppress('ada@example.test', MailProviderReport::Bounced);
        $this->changeEmail($guest, 'new@example.test');

        $sent = $this->send(['audience' => 'all', 'message' => 'See you soon']);
        self::assertSame(['email' => 1], $sent['queued']);
        $this->work();

        self::assertSame(['new@example.test'], Vec\map($this->toGuests(), static fn (array $sent): ?string => $sent['recipient']->emailAddress));
        self::assertTrue($suppressions->isSuppressed('ada@example.test'));
    }

    #[Test]
    public function theEmailIsSoirelysNoticeWithTheGuestsLinkAndNeverTheirWords(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->send(['audience' => 'all', 'subject' => 'Secret plans', 'message' => 'The cake is a surprise.']);
        $this->work();

        $sent = $this->toGuests();
        self::assertCount(1, $sent);
        $notice = $sent[0]['notification'];
        self::assertSame('emeka@example.test', $sent[0]['recipient']->emailAddress);
        self::assertStringContainsString('/i/', $notice->body);
        self::assertSame('Ìrè Events via Soirely', $notice->senderName);
        self::assertStringContainsString('To answer Funmi Adeyemi, reply on your page.', $notice->body);
        self::assertNotNull($notice->unsubscribe);
        self::assertStringEndsWith('Stop emails from Ìrè Events: ' . $notice->unsubscribe, $notice->body);
        self::assertStringNotContainsString('Secret plans', $notice->subject . $notice->body);
        self::assertStringNotContainsString('cake', $notice->subject . $notice->body);
    }

    #[Test]
    public function theEmailGoesToTheAddressFixedWhenTheMessageWentAndItsRowKeepsIt(): void
    {
        $guest = $this->add('Emeka Nwosu', 'emeka@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->changeEmail($guest, 'new@example.test');
        $this->work();

        self::assertSame('emeka@example.test', $this->toGuests()[0]['recipient']->emailAddress);
        self::assertSame('emeka@example.test', $this->deliveries($id)[0]['address']);
    }

    #[Test]
    public function chosenGuestsAreTheOnlyOnesItGoesTo(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', 'kemi@example.test');

        $sent = $this->send(['audience' => 'chosen', 'guestIds' => [$emeka], 'message' => 'Just you']);

        self::assertSame([['Emeka Nwosu', 'queued', null]], $this->states(Type\string()->coerce($sent['id'])));
    }

    /** @return iterable<string, array{array<string, mixed>, list<string>}> */
    public static function refusals(): iterable
    {
        yield 'a blank message' => [['audience' => 'all', 'message' => "   \n "], ['message']];
        yield 'a subject of 151' => [['audience' => 'all', 'subject' => Str\repeat('s', 151), 'message' => 'Hi'], ['subject']];
        yield 'a message of 10,001' => [['audience' => 'all', 'message' => Str\repeat('m', 10001)], ['message']];
        yield 'nobody chosen' => [['audience' => 'chosen', 'guestIds' => [], 'message' => 'Hi'], ['guestIds']];
        yield 'every field at once, in the form\'s order' => [['audience' => 'chosen', 'guestIds' => [], 'subject' => Str\repeat('s', 151), 'message' => ''], ['guestIds', 'subject', 'message']];
    }

    /**
     * @param array<string, mixed> $body
     * @param list<string>         $fields
     */
    #[Test]
    #[DataProvider('refusals')]
    public function aSendThatCannotGoIsRefusedOnEachFailingField(array $body, array $fields): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $refusal = $this->send($body);

        self::assertSame(422, $this->statusCode(), Json\encode($refusal));
        self::assertSame($fields, $this->paths($refusal['violations'] ?? []));
        self::assertSame(0, $this->messageCount());
    }

    #[Test]
    public function theLimitsThemselvesSendWithTheEndsTrimmed(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $this->send(['audience' => 'all', 'subject' => ' ' . Str\repeat('s', 150) . ' ', 'message' => Str\repeat('m', 10000) . "\n"]);

        self::assertSame(202, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function theLimitSentenceIsWrittenForTheLanguage(): void
    {
        $refusal = $this->send(['audience' => 'all', 'message' => Str\repeat('m', 10001)]);

        $expected = self::service(TranslatorInterface::class)->trans('validation.guest_message_too_long', ['count' => 10000], null, 'en');
        self::assertSame($expected, Type\string()->coerce(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($refusal['violations'] ?? [])[0]['message'] ?? null));
        self::assertStringContainsString('10,000', $expected);
    }

    #[Test]
    public function allGuestsOnAnEventWithNoneIsRefused(): void
    {
        $refusal = $this->send(['audience' => 'all', 'message' => 'Anyone?']);

        self::assertSame(422, $this->statusCode());
        self::assertSame(['audience'], $this->paths($refusal['violations'] ?? []));
    }

    #[Test]
    public function aMessageNoEmailCanAnnounceStillGoesOnTheirPages(): void
    {
        $this->add('Kemi Bello', null);

        $sent = $this->send(['audience' => 'all', 'message' => 'Hello']);

        self::assertSame(202, $this->statusCode());
        self::assertSame(['email' => 0], $sent['queued']);
        self::assertSame(1, $this->messageCount());
    }

    #[Test]
    public function aMessageWithNoSubjectIsSavedWithNone(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->send(['audience' => 'all', 'subject' => '   ', 'message' => "\nSee you soon\nLove"]);

        $listed = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages())['messages']);
        self::assertNull($listed[0]['subject']);
        self::assertSame('See you soon', $listed[0]['firstLine']);
    }

    /** @return iterable<string, array{string, int}> */
    public static function waits(): iterable
    {
        yield 'for credits' => ['2026-11-21T13:20:00+00:00', 0];
        yield 'for the morning' => ['2026-11-21T23:00:00+00:00', 100000];
    }

    #[Test]
    #[DataProvider('waits')]
    public function aTextStillWaitingWhenItsNumberTextsStopIsNeverSent(string $sentAt, int $credits): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        $this->setCredits($credits);
        self::mockTime(new DateTimeImmutable($sentAt));
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();

        self::service(GuestSuppressions::class)->stopTextsEverywhere('+447700900123');
        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-22T09:01:00+00:00'));
        $this->work();

        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame([['Oliver Grant', 'not_sent', 'opted_out']], $this->states($id));
        self::assertSame(100000, $this->creditsFree());
    }

    #[Test]
    public function aHeldTextWhoseCreditsReturnAtNightStopsReadingHeldAndGoesAtNine(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        $this->setCredits(0);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();

        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-21T23:00:00+00:00'));
        $this->work();

        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame([null], Vec\map($this->deliveries($id), static fn (array $row): mixed => $row['held']));
        self::assertSame(100000, $this->creditsFree());

        self::mockTime(new DateTimeImmutable('2026-11-22T09:00:00+00:00'));
        $this->work();
        self::assertCount(1, self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function aChannelWhoseNoticesWaitedForCreditsToldNobodyUntilOneIsHandedOver(): void
    {
        [$emeka] = $this->textedGuests(['Emeka Nwosu' => '+447700900124', 'Oliver Grant' => '+447700900123']);
        $this->setCredits(0);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();
        self::assertSame([['sms'], []], [$this->shown($id)['channels'], $this->shown($id)['toldBy']]);

        $this->setCredits($this->textCost($emeka, 9));
        self::mockTime(new DateTimeImmutable('2026-11-21T13:21:30+00:00'));
        $this->work();
        self::assertSame([['Emeka Nwosu', 'sent', null], ['Oliver Grant', 'queued', null]], $this->states($id));
        self::assertSame(['sms'], $this->shown($id)['toldBy']);

        self::service(Connection::class)->executeStatement("UPDATE notification_deliveries SET provider_report = 'bounced' WHERE status = 'sent'");
        self::assertSame(['sms'], $this->shown($id)['toldBy'], 'A failure reported after the handover leaves the channel.');
    }

    #[Test]
    public function aHoldReleasedIntoTheNightNamesItsChannelOnlyOnceTheTextGoes(): void
    {
        $oliver = $this->add('Oliver Grant', 'oliver@example.test');
        $this->changeMobile($oliver, '+447700900123');
        $this->setCredits(0);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['email', 'sms']])['id']);
        $this->work();
        self::assertSame(['email'], $this->shown($id)['toldBy']);

        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-21T23:00:00+00:00'));
        $this->work();
        self::assertSame([], $this->waiting());
        self::assertSame(['email'], $this->shown($id)['toldBy']);

        self::mockTime(new DateTimeImmutable('2026-11-22T09:00:00+00:00'));
        $this->work();
        self::assertSame(['email', 'sms'], $this->shown($id)['toldBy']);
    }

    #[Test]
    public function anOpenMessageIsToldWhenTheCreditsRunOutBeforeItsTextGoesAndWhenTheyArriveInTheNight(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->setCredits(0);

        self::assertSame(1, $this->signalsWhileWorking(), 'held for credits');
        self::assertSame(['credits'], Vec\map($this->deliveries($id), static fn (array $row): mixed => $row['held']));

        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-21T23:00:00+00:00'));

        self::assertSame(1, $this->signalsWhileWorking(), 'released into the night');
        self::assertSame([null], Vec\map($this->deliveries($id), static fn (array $row): mixed => $row['held']));
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function aTextOnlyWaitingForTheMorningNamesItsChannelAtOnce(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-21T23:00:00+00:00'));
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();

        self::assertSame([['Oliver Grant', 'queued', null]], $this->states($id));
        self::assertSame(['sms'], $this->shown($id)['toldBy']);
    }

    #[Test]
    public function aResendAfterTheHeldTextExpiredAddsNoChannelToTheFirstSend(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        $this->setCredits(0);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();
        self::mockTime(new DateTimeImmutable('2026-11-23T13:25:00+00:00'));
        $this->work();
        self::assertSame([['Oliver Grant', 'not_sent', 'too_late']], $this->states($id));
        self::assertSame([], $this->shown($id)['toldBy']);

        $this->setCredits(100000);
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['sms']]);
        self::assertSame(202, $this->statusCode());
        $this->work();

        self::assertCount(1, self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame([], $this->shown($id)['toldBy']);
    }

    #[Test]
    public function aTextWaitingForTheMorningReadsHeldOnlyWhileTheCreditsDoNotCoverIt(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        $this->setCredits(0);
        self::mockTime(new DateTimeImmutable('2026-11-21T23:00:00+00:00'));
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();
        self::assertSame(['credits'], Vec\map($this->deliveries($id), static fn (array $row): mixed => $row['held']));

        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-21T23:01:30+00:00'));
        $this->work();

        self::assertSame([null], Vec\map($this->deliveries($id), static fn (array $row): mixed => $row['held']));
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function aMessageNamesTheChannelsItWentByAndCountsEachGuestOnce(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', null);
        $this->changeMobile($emeka, '+2348031234567');
        $this->delivered(Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => ['sms', 'email']])['id']));

        $listed = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages())['messages']);
        self::assertSame([['email', 'sms'], 1, 2], [$listed[0]['channels'], $listed[0]['reached'], $listed[0]['deliveries']]);

        $shown = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->messages() . '/' . Type\string()->coerce($listed[0]['id']))['message']);
        self::assertSame([['email', 'sms'], 1], [$shown['channels'], $shown['reached']]);
        self::assertSame(['email', 'sms', 'email', 'sms'], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($shown['deliveries']), static fn (array $row): mixed => $row['channel']));
    }

    #[Test]
    public function aSentEmailIsNotReachedUntilItIsDeliveredAndAReportOfSpamCountsAsReached(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->work();

        self::assertSame([0, 0, 'sent'], [$this->listed()['reached'], $this->shown($id)['reached'], $this->states($id)[0][1]]);

        $this->complain($id);

        self::assertSame([1, 1], [$this->listed()['reached'], $this->shown($id)['reached']]);
    }

    #[Test]
    public function aDeliveredEmailReachesItsGuest(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->delivered($id);

        self::assertSame([1, 1, 'delivered'], [$this->listed()['reached'], $this->shown($id)['reached'], $this->states($id)[0][1]]);
    }

    #[Test]
    public function aMessageWhoseOnlyQueuedTextWaitsForTheMorningIsNotSendingAndReadsReachedNone(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        self::mockTime(new DateTimeImmutable('2026-11-21T23:00:00+00:00'));

        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();

        $shown = $this->shown($id);
        $listed = $this->listed();
        self::assertSame([true, false, false, 0, 0], [
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($shown['deliveries'])[0]['waitsForMorning'],
            $shown['sending'],
            $listed['sending'],
            $shown['reached'],
            $listed['reached'],
        ]);
    }

    #[Test]
    public function aTextBeingTriedAgainAfterATemporaryFailureIsStillSendingAndDoesNotWaitForTheMorning(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        self::mockTime(new DateTimeImmutable('2026-11-21T23:00:00+00:00'));
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();
        self::service(Connection::class)->executeStatement(
            "UPDATE notification_deliveries SET attempts = 1, next_attempt_at = '2026-11-21 23:01:00', last_error = 'timeout' WHERE source_id = :id",
            ['id' => $id],
        );

        $shown = $this->shown($id);
        self::assertSame([false, true, true], [
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($shown['deliveries'])[0]['waitsForMorning'],
            $shown['sending'],
            $this->listed()['sending'],
        ]);
    }

    #[Test]
    public function aTextWhoseRetryFallsInTheNightWaitsForTheMorningAndIsNotSending(): void
    {
        $oliver = $this->add('Oliver Grant', null);
        $this->changeMobile($oliver, '+447700900123');
        self::mockTime(new DateTimeImmutable('2026-11-21T19:50:00+00:00'));
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();
        self::service(Connection::class)->executeStatement(
            "UPDATE notification_deliveries SET status = 'pending', attempts = 1, next_attempt_at = '2026-11-21 20:02:00', last_error = 'timeout', provider_report = NULL, finished_at = NULL WHERE source_id = :id",
            ['id' => $id],
        );
        self::mockTime(new DateTimeImmutable('2026-11-21T20:03:00+00:00'));
        $this->work();

        $shown = $this->shown($id);
        self::assertSame([true, false, false], [
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($shown['deliveries'])[0]['waitsForMorning'],
            $shown['sending'],
            $this->listed()['sending'],
        ]);
    }

    #[Test]
    public function aMessageSentWithNoChannelTickedCountsEveryoneOnTheirPageAndCanBeEmailedAfterwards(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', 'kemi@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => []])['id']);

        $listed = $this->listed();
        $shown = $this->shown($id);
        self::assertSame([0, 2, 0], [$listed['reached'], $listed['deliveries'], $shown['reached']]);
        self::assertSame(['Emeka Nwosu', 'Kemi Bello'], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($shown['untold']), static fn (array $guest): mixed => $guest['name']));

        $check = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email']]);
        self::assertSame([200, 2, 2], [$this->statusCode(), $check['people'], $check['toldByEmail']], Json\encode($check));
        $sent = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['email']]);
        self::assertSame([202, ['email' => 2]], [$this->statusCode(), $sent['queued']], Json\encode($sent));
        self::assertSame([[], 2, [], []], [$this->shown($id)['untold'], $this->listed()['deliveries'], $this->shown($id)['channels'], $this->listed()['channels']]);
        self::assertSame(
            [['action' => 'guest_message.sent', 'email' => 2]],
            Vec\map(self::service(Connection::class)->fetchAllAssociative("SELECT action, (changes->'email'->>1)::int AS email FROM audit_entries WHERE action = 'guest_message.sent' AND changes->'message'->>1 = :id AND (changes->'email'->>1)::int > 0", ['id' => $id]), static fn (array $row): array => ['action' => $row['action'], 'email' => (int) $row['email']]),
        );
    }

    #[Test]
    public function theResendCheckCountsOnlyThoseATickedChannelTells(): void
    {
        $tomas = $this->add('Tomás Ferreira', null);
        $this->add('Joaquín Ruiz', null);
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->work();
        self::reportMail(MailEventKind::HardBounce, $this->deliveryOf($id, 'emeka@example.test'), 'emeka@example.test');
        $this->changeMobile($tomas, '+447700900123');
        $this->changeEmail($emeka, 'emeka.n@example.test');

        $email = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email']]);
        self::assertSame([200, 1, 3, 2], [$this->statusCode(), $email['people'], $email['of'], Iter\count(Type\vec(Type\mixed())->coerce($email['cantBeTold']))], Json\encode($email));

        $sms = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['sms']]);
        self::assertSame([1, 2], [$sms['people'], Iter\count(Type\vec(Type\mixed())->coerce($sms['cantBeTold']))], Json\encode($sms));

        $whatsApp = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email', 'whatsapp']]);
        self::assertSame(
            [['email', 'no_address'], ['whatsapp', 'no_whatsapp_consent']],
            Vec\map(
                Type\vec(Type\dict(Type\string(), Type\string()))->coerce(Vec\filter(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($whatsApp['cantBeTold']), static fn (array $guest): bool => 'Joaquín Ruiz' === $guest['name'])[0]['reasons'] ?? []),
                static fn (array $reason): array => [$reason['channel'], $reason['reason']],
            ),
            Json\encode($whatsApp),
        );

        $none = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => []]);
        self::assertSame([0, 3], [$none['people'], $none['of']], Json\encode($none));
        self::assertSame(
            [['Emeka Nwosu', [], null], ['Joaquín Ruiz', [], null], ['Tomás Ferreira', [], null]],
            Vec\sort(Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($none['cantBeTold']), static fn (array $guest): array => [$guest['name'], $guest['reasons'], $guest['reason']])),
            Json\encode($none),
        );

        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email'], 'guestId' => $emeka]);
        self::assertSame(200, $this->statusCode());
    }

    #[Test]
    public function resendExcludesAddressesOnTheGlobalSuppressionList(): void
    {
        $this->add('Tomás Ferreira', 'tomas@example.test');
        $this->add('Diego Herrera', 'diego@example.test');
        $this->add('Joaquín Ruiz', null);
        $this->add('Kemi Bello', 'kemi@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => []])['id']);

        $suppressions = self::service(EmailSuppressions::class);
        $suppressions->suppress('TOMAS@example.test', MailProviderReport::Bounced);
        $suppressions->suppress('diego@example.test', MailProviderReport::Complained);

        $path = $this->messages() . '/' . $id . '/resend';
        $email = $this->as($this->owner, 'POST', $path . '/check', ['channels' => ['email']]);
        self::assertSame([200, 1, 1], [$this->statusCode(), $email['people'], $email['toldByEmail']]);
        $both = $this->as($this->owner, 'POST', $path . '/check', ['channels' => ['email', 'sms']]);
        self::assertSame([200, 1, 1], [$this->statusCode(), $both['people'], $both['toldByEmail']]);

        $reasons = static fn (array $check): array => Dict\from_entries(Vec\map(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($check['cantBeTold']),
            static fn (array $guest): array => [Type\string()->coerce($guest['name']), $guest['reasons']],
        ));
        self::assertSame([['channel' => 'email', 'reason' => 'bouncing']], $reasons($email)['Tomás Ferreira']);
        self::assertSame([
            ['channel' => 'email', 'reason' => 'bouncing'],
            ['channel' => 'sms', 'reason' => 'no_address'],
        ], $reasons($both)['Tomás Ferreira']);
        self::assertSame([['channel' => 'email', 'reason' => 'complained']], $reasons($email)['Diego Herrera']);
        self::assertSame([['channel' => 'email', 'reason' => 'no_address']], $reasons($email)['Joaquín Ruiz']);

        $sent = $this->as($this->owner, 'POST', $path, ['channels' => ['email']]);
        self::assertSame([202, ['email' => 1]], [$this->statusCode(), $sent['queued']]);
    }

    #[Test]
    public function anEmailOnlyMessageRemembersThatTheGuestHadNoPhone(): void
    {
        $guest = $this->add('Joaquín Ruiz', null);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        self::assertTrue($this->deliveries($id)[0]['lackedPhone']);

        $now = new DateTimeImmutable('2026-11-21T13:21:00+00:00');
        self::mockTime($now);
        self::em()->clear();
        (self::em()->find(Guest::class, $guest) ?? self::fail('No guest'))->setMobile('+447700900123', $now);
        self::em()->flush();

        self::assertTrue($this->deliveries($id)[0]['lackedPhone']);
        self::assertSame(['phoneAdded'], Type\dict(Type\string(), Type\mixed())->coerce($this->shown($id)['updated'])[$guest]);

        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['sms']]);
        self::assertSame(202, $this->statusCode());
        self::assertSame([], $this->shown($id)['updated']);
    }

    #[Test]
    public function theNotConfirmedLineCountsOnlyThoseATickedChannelTells(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($emeka, '+2348031234567');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->work();
        self::mockTime(new DateTimeImmutable('2026-11-22T14:30:00+00:00'));
        self::service(Connection::class)->executeStatement('UPDATE guests SET email = NULL WHERE id = :id', ['id' => $emeka]);

        $email = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email']]);
        self::assertSame([0, 0], [$email['people'], $email['notConfirmed']], Json\encode($email));
        $sms = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['sms']]);
        self::assertSame([1, 1], [$sms['people'], $sms['notConfirmed']], Json\encode($sms));
    }

    #[Test]
    public function aSecondResendFindsTheFirstInProgressAndSendsNothing(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->work();
        self::reportMail(MailEventKind::HardBounce, $this->deliveryOf($id), 'emeka@example.test');
        $this->changeEmail($emeka, 'emeka.n@example.test');

        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['email']]);
        self::assertSame(202, $this->statusCode());
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['email']]);
        self::assertSame(409, $this->statusCode());
        self::assertSame(2, Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM notification_deliveries WHERE source_id = :id', ['id' => $id])));
    }

    #[Test]
    public function tryingSmsIsOfferedOnceANumberIsAddedWhereTheTextLineReadNoPhoneNumber(): void
    {
        $kemi = $this->add('Kemi Bello', null);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => ['email', 'sms']])['id']);
        $this->work();
        $this->changeMobile($kemi, '+447700900123');

        self::assertSame([$kemi], $this->shown($id)['textable']);
    }

    #[Test]
    public function markAsToldCountsTheGuestReachedWithWhoAndWhenAndUndoTakesItBack(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', null);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->work();
        self::mockTime(new DateTimeImmutable('2026-11-21T14:05:00+00:00'));

        $this->as($this->owner, 'PUT', $this->messages() . '/' . $id . '/told/' . $emeka);
        self::assertSame(204, $this->statusCode());
        $this->as($this->owner, 'PUT', $this->messages() . '/' . $id . '/told/' . $emeka);
        self::assertSame(204, $this->statusCode());

        $shown = $this->shown($id);
        self::assertSame([$emeka => ['by' => 'Person', 'at' => '2026-11-21T14:05:00+00:00']], $shown['told']);
        self::assertSame([1, 1], [$shown['reached'], $this->listed()['reached']]);

        $this->as($this->owner, 'DELETE', $this->messages() . '/' . $id . '/told/' . $emeka);
        self::assertSame(204, $this->statusCode());

        self::assertSame([[], 0, 0], [$this->shown($id)['told'], $this->shown($id)['reached'], $this->listed()['reached']]);
    }

    #[Test]
    public function aGuestRemovedAfterAMessageSentWithNoChannelTickedIsNeitherNamedNorResentTo(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $kemi = $this->add('Kemi Bello', 'kemi@example.test');
        $tunde = $this->add('Tunde Ade', 'tunde@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => []])['id']);
        self::service(Connection::class)->executeStatement('UPDATE guests SET removed_at = NOW() WHERE id = :id', ['id' => $tunde]);

        self::assertSame(['Emeka Nwosu', 'Kemi Bello'], Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->shown($id)['untold']), static fn (array $guest): mixed => $guest['name']));
        $check = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email']]);
        self::assertSame([200, 2, 2], [$this->statusCode(), $check['people'], $check['of']], Json\encode($check));
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email'], 'guestId' => $tunde]);
        self::assertSame(409, $this->statusCode());
        self::assertFalse($this->shown($id)['noRecipientsLeft']);
        self::assertFalse($this->listed()['noRecipientsLeft']);

        self::service(Connection::class)->executeStatement('UPDATE guests SET removed_at = NOW() WHERE id = :id', ['id' => $emeka]);
        $guest = '/api/events/' . $this->eventId . '/guests/' . $kemi;
        $this->as($this->owner, 'DELETE', $guest);
        $this->as($this->owner, 'POST', $guest . '/erasure');
        self::assertSame(204, $this->statusCode());
        $shown = $this->shown($id);
        $row = $this->listed();
        self::assertSame([true, [], []], [$shown['noRecipientsLeft'], $shown['deliveries'], $shown['untold']]);
        self::assertSame([true, 0], [$row['noRecipientsLeft'], $row['deliveries']]);
    }

    #[Test]
    public function anOlderMessageSentWithNoChannelTickedDoesNotClaimItsRecipientsAreGone(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => []])['id']);
        self::service(Connection::class)->executeStatement('UPDATE guest_messages SET went_to = NULL WHERE id = :id', ['id' => $id]);

        $shown = $this->shown($id);
        self::assertSame([1, [], []], [$shown['people'], $shown['channels'], $shown['deliveries']]);
        self::assertNull($shown['followUpRecipients']);
        self::assertFalse($shown['noRecipientsLeft']);
        self::assertFalse($this->listed()['noRecipientsLeft']);
    }

    #[Test]
    public function aGuestRemovedOrErasedAfterTheirEmailBouncedLeavesTheRowsTheButtonAndTheCheckAlike(): void
    {
        $kemi = $this->add('Kemi Bello', 'kemi@example.test');
        $tunde = $this->add('Tunde Ade', 'tunde@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->work();
        foreach (['kemi@example.test', 'tunde@example.test'] as $email) {
            self::reportMail(MailEventKind::HardBounce, $this->deliveryOf($id, $email), $email);
        }
        $this->changeEmail($kemi, 'kemi.bello@example.test');
        $connection = self::service(Connection::class);

        $connection->executeStatement('UPDATE guests SET removed_at = NOW() WHERE id = :id', ['id' => $tunde]);
        self::assertSame([['Kemi Bello', 'bounced', null]], $this->states($id));
        self::assertSame(1, $this->listed()['deliveries']);
        $check = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email']]);
        self::assertSame([200, 1, 1], [$this->statusCode(), $check['people'], $check['of']], Json\encode($check));
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email'], 'guestId' => $tunde]);
        self::assertSame(409, $this->statusCode(), 'Removed, so not sent to again.');

        $connection->executeStatement('DELETE FROM guests WHERE id = :id', ['id' => $tunde]);
        self::assertSame([['Kemi Bello', 'bounced', null]], $this->states($id), 'Erased once the undo ran out: no row with no name.');
        self::assertSame(1, $this->listed()['deliveries']);
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email']]);
        self::assertSame(200, $this->statusCode());

        $connection->executeStatement('UPDATE guests SET removed_at = NOW() WHERE id = :id', ['id' => $kemi]);
        self::assertSame([[], 0, 0], [$this->states($id), $this->shown($id)['reached'], $this->listed()['deliveries']]);
        self::assertTrue($this->shown($id)['noRecipientsLeft']);
        self::assertTrue($this->listed()['noRecipientsLeft']);

        $connection->executeStatement('UPDATE guest_messages SET went_to = NULL, went_check = NULL WHERE id = :id', ['id' => $id]);
        self::assertTrue($this->shown($id)['noRecipientsLeft']);
        self::assertTrue($this->listed()['noRecipientsLeft']);
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email']]);
        self::assertSame(409, $this->statusCode(), 'Nobody left to send to, not a refused choice.');
    }

    #[Test]
    public function aResendBySmsIncludingANotConfirmedTextTakesTheCreditsItsCheckShowedUnderAUsageRecordOfItsOwn(): void
    {
        $emeka = $this->add('Emeka Nwosu', null);
        $this->changeMobile($emeka, '+2348031234567');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['sms']])['id']);
        $this->work();
        self::mockTime(new DateTimeImmutable('2026-11-22T14:30:00+00:00'));
        $before = $this->creditsFree();

        $check = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['sms']]);
        self::assertSame([200, 1, 1], [$this->statusCode(), $check['people'], $check['notConfirmed']], Json\encode($check));
        $used = Type\shape(['used' => Type\int()], true)->coerce($check['credits'])['used'];
        self::assertSame($this->textCost($emeka, 62), $used);

        $sent = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['sms'], 'rates' => $check['rates']]);
        self::assertSame([202, ['sms' => 1]], [$this->statusCode(), $sent['queued']], Json\encode($sent));
        $this->work();

        self::assertCount(2, self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame($used, $before - $this->creditsFree(), 'The resend is charged, never free under the first text\'s key.');
        $records = self::service(Connection::class)->fetchAllAssociative(
            <<<'SQL'
                SELECT d.source_id, d.round > 0 AS again
                FROM usage_records r
                JOIN notification_deliveries d ON d.id::text = r.idempotency_key
                ORDER BY d.round
                SQL,
        );
        self::assertSame([['source_id' => $id, 'again' => false], ['source_id' => $id, 'again' => true]], $records);
    }

    #[Test]
    public function trySmsInsteadWithTooFewCreditsEndsHeldAndTheResendLeavesThemOut(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($emeka, '+2348031234567');
        $kemi = $this->add('Kemi Bello', 'kemi@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.'])['id']);
        $this->work();
        foreach (['emeka@example.test', 'kemi@example.test'] as $email) {
            self::reportMail(MailEventKind::HardBounce, $this->deliveryOf($id, $email), $email);
        }
        $this->changeEmail($kemi, 'kemi.bello@example.test');
        $this->setCredits(0);

        $check = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/try-sms/' . $emeka . '/check');
        self::assertSame([200, 1, ['used' => 0, 'after' => 0], $this->textCost($emeka, 62)], [$this->statusCode(), $check['textsHeld'], $check['credits'], $check['smsCredits']], Json\encode($check));
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/try-sms/' . $emeka, ['rates' => $check['rates']]);
        self::assertSame(202, $this->statusCode());
        $this->work();

        self::assertCount(0, self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame([['Emeka Nwosu', 'bounced', null], ['Emeka Nwosu', 'queued', null], ['Kemi Bello', 'bounced', null]], $this->states($id));
        self::assertSame([['Emeka Nwosu', 'sms', $id]], Vec\map($this->waiting(), static fn (array $row): array => [$row[0], $row[1], $row[2]]));

        $resend = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email']]);
        self::assertSame([200, 1, 1, 0], [$this->statusCode(), $resend['people'], $resend['leftOutHeld'], $resend['leftOutInProgress']], Json\encode($resend));
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['sms'], 'guestId' => $emeka]);
        self::assertSame(409, $this->statusCode(), 'The text is held for credits, so not sent again.');
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email'], 'guestId' => $emeka]);
        self::assertSame(200, $this->statusCode(), 'The email bounced, and the held text does not hold it back.');
    }

    /** @return iterable<string, array{int}> */
    public static function otherChannelStillTelling(): iterable
    {
        yield 'the text sent an hour ago' => [100];
        yield 'the text held for credits' => [0];
    }

    #[Test]
    #[DataProvider('otherChannelStillTelling')]
    public function sendToThemAgainAfterABouncedEmailGoesWhileTheirTextIsStillOnItsWay(int $credits): void
    {
        $ada = $this->add('Ada Obi', 'ada@example.test');
        $this->changeMobile($ada, '+2348031234567');
        $this->setCredits($credits);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.', 'channels' => ['email', 'sms']])['id']);
        $this->work();
        self::reportMail(MailEventKind::HardBounce, $this->deliveryOf($id, 'ada@example.test'), 'ada@example.test');
        $this->changeEmail($ada, 'ada.obi@example.test');
        self::mockTime(new DateTimeImmutable('+1 hour'));

        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email'], 'guestId' => $ada]);
        self::assertSame(200, $this->statusCode());
        $sent = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['email'], 'guestId' => $ada]);
        self::assertSame([202, ['email' => 1]], [$this->statusCode(), $sent['queued']], Json\encode($sent));

        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['email'], 'guestId' => $ada]);
        self::assertSame(409, $this->statusCode(), 'The new email is in progress.');
    }

    #[Test]
    public function aGuestMarkedAsToldOnAMessageSentWithNoChannelTickedCountsAsReachedInTheList(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', null);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => []])['id']);

        $this->as($this->owner, 'PUT', $this->messages() . '/' . $id . '/told/' . $emeka);
        self::assertSame(204, $this->statusCode());

        $listed = $this->listed();
        self::assertSame([1, 1, 2], [$this->shown($id)['reached'], $listed['reached'], $listed['deliveries']]);
    }

    #[Test]
    public function markAsToldNeedsMessagesManageAndAGuestOfTheEvent(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);

        $this->as($viewer, 'PUT', $this->messages() . '/' . $id . '/told/' . $emeka);
        self::assertSame(403, $this->statusCode());
        $this->as($viewer, 'DELETE', $this->messages() . '/' . $id . '/told/' . $emeka);
        self::assertSame(403, $this->statusCode());

        $this->as($this->owner, 'PUT', $this->messages() . '/' . $id . '/told/0193a1c4-0000-7000-8000-000000000000');
        self::assertSame(404, $this->statusCode());

        $since = $this->add('Tunde Ade', 'tunde@example.test');
        $this->as($this->owner, 'PUT', $this->messages() . '/' . $id . '/told/' . $since);
        self::assertSame(404, $this->statusCode(), 'The message never went to a guest added since.');
    }

    #[Test]
    public function trySmsInsteadAfterABouncedEmailTextsTheNoticeUnderAUsageRecordOfItsOwnTiedToTheMessage(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($emeka, '+2348031234567');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Dinner starts at seven.'])['id']);
        $this->work();
        self::reportMail(MailEventKind::HardBounce, $this->deliveryOf($id), 'emeka@example.test');
        $before = $this->creditsFree();
        self::assertSame([$emeka], $this->shown($id)['textable'], 'Offered Try SMS instead beside the bounced email.');

        $check = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/try-sms/' . $emeka . '/check');
        self::assertSame([200, 1, 0], [$this->statusCode(), $check['toldByTexts'], $check['toldByEmail']], Json\encode($check));
        $notices = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages() . '/preview/' . $emeka)['notices']);
        $text = Type\shape(['parts' => Type\int(), 'unicode' => Type\bool(), 'characters' => Type\int()], true)->coerce(Iter\search($notices, static fn (array $notice): bool => 'sms' === $notice['channel']));
        self::assertSame(['parts' => $text['parts'], 'unicode' => $text['unicode'], 'characters' => $text['characters']], $check['sms'], 'The guest\'s own notice, counted as their preview counts it.');
        $sent = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/try-sms/' . $emeka, ['rates' => $check['rates']]);
        self::assertSame([202, ['sms' => 1]], [$this->statusCode(), $sent['queued']], Json\encode($sent));
        $this->work();

        self::assertSame([['Emeka Nwosu', 'bounced', null], ['Emeka Nwosu', 'sent', null]], $this->states($id));
        self::assertSame([], $this->shown($id)['textable'], 'Texted once for this message, so not offered again.');
        self::assertSame(['email'], $this->shown($id)['channels'], 'The message went by email; a text after it does not tick SMS on its resend.');
        self::assertSame(Type\shape(['used' => Type\int()], true)->coerce($check['credits'])['used'], $before - $this->creditsFree());
        $recovered = self::service(Connection::class)->fetchAllAssociative(
            <<<'SQL'
                SELECT d.source_id, d.channel
                FROM usage_records r
                JOIN notification_deliveries d ON d.id::text = r.idempotency_key
                WHERE d.round > 0
                SQL,
        );
        self::assertSame([['source_id' => $id, 'channel' => 'sms']], $recovered);

        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/try-sms/' . $emeka . '/check');
        self::assertSame(409, $this->statusCode(), 'A guest already texted for this message is not offered Try SMS instead again.');
    }

    #[Test]
    public function aGuestWhoseAddressChangedOrWasAddedSinceReadsUpdatedUntilSentToIt(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@gmial.test');
        $kemi = $this->add('Kemi Bello', null);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => ['email', 'sms']])['id']);
        $this->work();

        self::assertEquals([], $this->shown($id)['updated']);

        self::em()->clear();
        (self::em()->find(Guest::class, $emeka) ?? self::fail('no guest'))->setEmail('emeka@gmail.test');
        (self::em()->find(Guest::class, $kemi) ?? self::fail('no guest'))->setEmail('kemi@example.test');
        self::em()->flush();
        $this->changeMobile($kemi, '+2348031234567');

        self::assertEquals([$emeka => ['emailChanged'], $kemi => ['emailAdded', 'phoneAdded']], $this->shown($id)['updated']);

        self::mockTime(new DateTimeImmutable('+25 hours'));
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['email'], 'guestId' => $emeka]);
        self::assertSame(202, $this->statusCode(), 'Not confirmed after 24 hours, so sent again.');

        self::assertEquals([$kemi => ['emailAdded', 'phoneAdded']], $this->shown($id)['updated'], 'Sent to the new address, so no longer Updated.');
    }

    #[Test]
    public function trySmsInsteadIsRefusedWhileTheGuestIsStillBeingTold(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($emeka, '+2348031234567');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);

        self::assertSame([], $this->shown($id)['textable']);
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/try-sms/' . $emeka . '/check');
        self::assertSame(409, $this->statusCode());
    }

    #[Test]
    public function trySmsInsteadIsOfferedOnlyToANumberThatTakesTextsAndOnlyToThoseWhoManageMessages(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($emeka, '+2348031234567');
        $this->add('Tomás Ferreira', 'tomas@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->work();
        foreach (['emeka@example.test', 'tomas@example.test'] as $email) {
            self::reportMail(MailEventKind::HardBounce, $this->deliveryOf($id, $email), $email);
        }

        self::assertSame([$emeka], $this->shown($id)['textable'], 'Tomás has no mobile number.');
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);
        self::assertSame([], Type\shape(['message' => Type\shape(['textable' => Type\mixed()], true)], true)->coerce($this->as($viewer, 'GET', $this->messages() . '/' . $id))['message']['textable']);
    }

    #[Test]
    public function tellOnWhatsAppIsOfferedToEveryoneNotReachedWithANumberThatTakesTextsAndHandsOutTheirOwnNotice(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($emeka, '+2348031234567');
        $this->add('Tomás Ferreira', 'tomas@example.test');
        $stopped = $this->add('Kemi Bello', 'kemi@example.test');
        $this->changeMobile($stopped, '+2348039876543');
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Texts, '+2348039876543', GuestSuppressionReason::OptedOut);
        $told = $this->add('Ada Obi', 'ada@example.test');
        $this->changeMobile($told, '+2348035550000');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'The venue has moved.'])['id']);

        self::assertEqualsCanonicalizing([$emeka, $told], $this->shown($id)['whatsAppable'], 'Offered while the email is still in progress, as Mark as told in person is; never to Tomás, with no mobile, or Kemi, whose number stopped texts.');
        self::assertSame([$stopped], $this->shown($id)['textsStopped'], 'Kemi\'s row says why, though no text went for this message.');
        $this->as($this->owner, 'PUT', $this->messages() . '/' . $id . '/told/' . $told);
        self::assertSame([$emeka], $this->shown($id)['whatsAppable'], 'Marked as told, so reached.');

        $before = $this->creditsFree();
        $tell = $this->as($this->owner, 'GET', $this->messages() . '/' . $id . '/whatsapp');
        self::assertSame(200, $this->statusCode());
        $guests = Type\dict(Type\string(), Type\shape(['mobile' => Type\string(), 'text' => Type\string()]))->coerce($tell['guests']);
        self::assertSame([$emeka], Vec\keys($guests));
        self::assertSame('+2348031234567', $guests[$emeka]['mobile']);
        self::assertStringContainsString(Guest::PAGE_PATH . $this->pageToken($emeka), $guests[$emeka]['text'], 'The guest\'s own link, whole.');
        self::assertStringNotContainsString('The venue has moved.', $guests[$emeka]['text'], 'Soirely\'s notice, never the message.');
        self::assertSame($before, $this->creditsFree(), 'Soirely sends nothing, so nothing is spent.');

        $texts = [];
        foreach (['en', 'es', 'fr', 'pt'] as $language) {
            self::em()->clear();
            (self::em()->find(Guest::class, $emeka) ?? self::fail('no guest'))->setLanguage($language);
            self::em()->flush();
            $texts[$language] = Type\string()->coerce(Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages() . '/' . $id . '/whatsapp')['guests'])[$emeka]['text']);
        }
        self::assertCount(4, Vec\unique($texts), 'The notice in the guest\'s own language: ' . Json\encode($texts));
        $was = $this->pageToken($emeka);
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests/' . $emeka . '/link/replace');
        $replaced = Type\string()->coerce(Type\dict(Type\string(), Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages() . '/' . $id . '/whatsapp')['guests'])[$emeka]['text']);
        self::assertStringContainsString(Guest::PAGE_PATH . $this->pageToken($emeka), $replaced, 'After Replace link, the new one.');
        self::assertStringNotContainsString($was, $replaced);
        self::assertSame([['Ada Obi', 'queued', null], ['Emeka Nwosu', 'queued', null], ['Kemi Bello', 'queued', null], ['Tomás Ferreira', 'queued', null]], $this->states($id), 'No delivery is added.');

        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'draft' WHERE id = :id", ['id' => $this->eventId]);
        $this->as($this->owner, 'GET', $this->messages() . '/' . $id . '/whatsapp');
        self::assertSame([409, ErrorCode::EventStateInvalid->type()], [$this->statusCode(), $this->last()['type'] ?? null], 'Off on a Draft.');
        $this->as($this->owner, 'DELETE', $this->messages() . '/' . $id . '/told/' . $told);
        self::assertSame(204, $this->statusCode(), 'Mark as told still works on a Draft.');
        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'live' WHERE id = :id", ['id' => $this->eventId]);

        self::mockTime(new DateTimeImmutable('2031-01-20T12:00:00+00:00'));
        $this->as($this->owner, 'GET', $this->messages() . '/' . $id . '/whatsapp');
        self::assertSame([409, ErrorCode::EventStateInvalid->type()], [$this->statusCode(), $this->last()['type'] ?? null], 'Off on an event that can\'t send.');
        $this->as($this->owner, 'PUT', $this->messages() . '/' . $id . '/told/' . $emeka);
        self::assertSame(204, $this->statusCode(), 'Mark as told still works there.');
    }

    #[Test]
    public function aNumberThatStoppedTextsAfterItsTextWentSaysSoUnlessTheTextWasRefusedForIt(): void
    {
        $kemi = $this->add('Kemi Bello', 'kemi@example.test');
        $this->changeMobile($kemi, '+2348039876543');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'The venue has moved.'])['id']);
        self::service(Connection::class)->executeStatement("UPDATE notification_deliveries SET channel = 'sms', status = 'failed', not_sent_reason = 'failed' WHERE source_id = :id", ['id' => $id]);
        self::assertSame([], $this->shown($id)['textsStopped']);

        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Texts, '+2348039876543', GuestSuppressionReason::OptedOut);
        self::assertSame([[$kemi], []], [$this->shown($id)['textsStopped'], $this->shown($id)['whatsAppable']], 'Her text Failed, then she replied STOP: the row says why Tell on WhatsApp is withheld.');

        self::service(Connection::class)->executeStatement("UPDATE notification_deliveries SET not_sent_reason = 'opted_out' WHERE source_id = :id", ['id' => $id]);
        self::assertSame([], $this->shown($id)['textsStopped'], 'Refused for it, so its SMS line already says so (sc-3946).');
    }

    /** @return iterable<string, array{string, int}> how the email to the guest stands, and how many hours on Who it reached is read */
    public static function notReachedByEmail(): iterable
    {
        yield 'Sending…' => ["status = 'pending'", 0];
        yield 'Held' => ["status = 'pending', held = 'credits'", 0];
        yield 'Bounced' => ["status = 'sent', provider_report = 'bounced'", 0];
        yield 'Failed' => ["status = 'failed', not_sent_reason = 'failed'", 0];
        yield 'Not confirmed' => ["status = 'sent'", 25];
        yield 'Too late' => ["status = 'too_late'", 0];
        yield 'Unsubscribed' => ["status = 'failed', not_sent_reason = 'unsubscribed'", 0];
        yield 'Skipped, bouncing' => ["status = 'failed', not_sent_reason = 'bouncing'", 0];
        yield 'Skipped, complained' => ["status = 'failed', not_sent_reason = 'complained'", 0];
        yield 'Has not agreed to WhatsApp' => ["channel = 'whatsapp', status = 'failed', not_sent_reason = 'no_whatsapp_consent'", 0];
    }

    #[Test]
    #[DataProvider('notReachedByEmail')]
    public function tellOnWhatsAppIsOfferedInEveryNotReachedGroupAndNeverToACompanion(string $standing, int $hoursLater): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test', ['Ada Nwosu']);
        $this->changeMobile($emeka, '+2348031234567');
        $companion = Type\string()->coerce(self::service(Connection::class)->fetchOne("SELECT id FROM guests WHERE full_name = 'Ada Nwosu'"));
        $this->changeMobile($companion, '+2348035550000');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'The venue has moved.'])['id']);
        self::service(Connection::class)->executeStatement('UPDATE notification_deliveries SET ' . $standing . ' WHERE source_id = :id', ['id' => $id]);
        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:00+00:00')->modify(Str\format('+%d hours', $hoursLater)));

        self::assertSame([$emeka], $this->shown($id)['whatsAppable'], 'Not reached, with a number that takes texts; the companion never.');
        $tell = $this->as($this->owner, 'GET', $this->messages() . '/' . $id . '/whatsapp');
        self::assertSame([200, [$emeka]], [$this->statusCode(), Vec\keys(Type\dict(Type\string(), Type\mixed())->coerce($tell['guests']))], Json\encode($tell));
    }

    #[Test]
    public function tellOnWhatsAppNeedsGuestsManageAndMessagesManage(): void
    {
        $this->client->disableReboot();
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($emeka, '+2348031234567');
        $stopped = $this->add('Kemi Bello', 'kemi@example.test');
        $this->changeMobile($stopped, '+2348039876543');
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Texts, '+2348039876543', GuestSuppressionReason::OptedOut);
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'The venue has moved.'])['id']);
        self::assertSame([[$emeka], [$stopped]], [$this->shown($id)['whatsAppable'], $this->shown($id)['textsStopped']]);
        $directory = self::service(WithholdingMembershipDirectory::class);

        $directory->withhold(Permission::GuestsManage);
        self::assertSame([], $this->shown($id)['whatsAppable'], 'messages.manage without guests.manage: the number is not theirs to see.');
        self::assertSame([], $this->shown($id)['textsStopped'], 'Nor whose number stopped texts.');
        $this->as($this->owner, 'GET', $this->messages() . '/' . $id . '/whatsapp');
        self::assertSame(403, $this->statusCode());
        $directory->restore();

        $viewer = $this->member('viewer@ire.events', EventRole::CanView);
        self::assertSame([], Type\shape(['message' => Type\shape(['whatsAppable' => Type\mixed()], true)], true)->coerce($this->as($viewer, 'GET', $this->messages() . '/' . $id))['message']['whatsAppable'], 'Without messages.manage.');
        $this->as($viewer, 'GET', $this->messages() . '/' . $id . '/whatsapp');
        self::assertSame(403, $this->statusCode());
    }

    #[Test]
    public function aGuestWhoSeesTheMessageOnTheirPageIsReachedAfterTheirOnlyDeliveryBounces(): void
    {
        $ada = $this->add('Ada', 'ada@example.test');
        $bisi = $this->add('Bisi', 'bisi@example.test');
        $this->changeMobile($ada, '+2348031234567');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => ['email']])['id']);
        $this->work();
        foreach ([$ada => 'ada', $bisi => 'bisi'] as $guest => $name) {
            $email = $name . '@example.test';
            self::reportMail(MailEventKind::HardBounce, $this->deliveryOf($id, $email), $email);
            $this->changeEmail($guest, $name . '.new@example.test');
        }

        $before = $this->shown($id);
        self::assertSame([['Ada', 'bounced', null], ['Bisi', 'bounced', null]], $this->states($id));
        self::assertSame([0, 2, [], [$ada]], [$before['reached'], $before['people'], $before['pageSeen'], $before['textable']]);
        $resend = $this->messages() . '/' . $id . '/resend';
        $channels = ['channels' => ['email']];
        $check = $this->as($this->owner, 'POST', $resend . '/check', $channels);
        self::assertSame([200, 2, 2], [$this->statusCode(), $check['people'], $check['of']]);

        $look = ['token' => $this->pageToken($ada), 'messages' => [$id]];
        $this->as($this->owner, 'POST', '/api/guest-links/messages/seen', $look);
        self::assertSame(204, $this->statusCode());
        self::assertSame([], $this->shown($id)['pageSeen']);

        $this->client->jsonRequest('POST', '/api/guest-links/messages/seen', $look);
        self::assertSame(204, $this->statusCode());

        $after = $this->shown($id);
        self::assertSame([$ada => '2026-11-21T13:20:00+00:00'], $after['pageSeen']);
        self::assertSame([1, 2], [$after['reached'], $after['people']]);
        self::assertSame([], $after['textable']);
        $summary = $this->listed();
        self::assertSame([1, 2], [$summary['reached'], $summary['deliveries']]);
        $check = $this->as($this->owner, 'POST', $resend . '/check', $channels);
        self::assertSame([200, 1, 1], [$this->statusCode(), $check['people'], $check['of']]);
        $this->as($this->owner, 'POST', $resend . '/check', [...$channels, 'guestId' => $ada]);
        self::assertSame(409, $this->statusCode());

        $sent = $this->as($this->owner, 'POST', $resend, $channels);
        self::assertSame([202, ['email' => 1]], [$this->statusCode(), $sent['queued']]);
        $queued = Vec\filter($this->deliveries($id), static fn (array $delivery): bool => 'queued' === $delivery['state']);
        self::assertSame([$bisi], Vec\map($queued, static fn (array $delivery): mixed => $delivery['guestId']));
    }

    #[Test]
    public function resendLeavesOutTheReachedTheToldAndThoseInProgressAndIncludesTheNotConfirmed(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $kemi = $this->add('Kemi Bello', 'kemi@example.test');
        $ada = $this->add('Ada Obi', 'ada@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->delivered($id);
        $this->as($this->owner, 'PUT', $this->messages() . '/' . $id . '/told/' . $ada);
        $late = $this->add('Tunde Ade', 'tunde@example.test');

        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email']]);
        self::assertSame(409, $this->statusCode(), 'Kemi is in progress for 24 hours.');

        self::mockTime(new DateTimeImmutable('2026-11-22T14:30:00+00:00'));
        $check = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email']]);
        self::assertSame([200, 1, 0, 1], [$this->statusCode(), $check['people'], $check['leftOutInProgress'], $check['notConfirmed']], Json\encode($check));
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email'], 'guestId' => $late]);
        self::assertSame(409, $this->statusCode(), 'A guest added since was never sent this message.');

        $sent = $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['email']]);
        self::assertSame([202, ['email' => 1]], [$this->statusCode(), $sent['queued']], Json\encode($sent));
        self::assertSame(['kemi@example.test'], Vec\map(Vec\filter($this->deliveries($id), static fn (array $delivery): bool => 'queued' === $delivery['state']), static fn (array $delivery): mixed => $delivery['address']));

        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend/check', ['channels' => ['email'], 'guestId' => $kemi]);
        self::assertSame(409, $this->statusCode(), 'Kemi is in progress again.');
    }

    #[Test]
    public function theRecoverySendsNeedMessagesManageAndAnEventThatCanSendWhileMarkAsToldStillWorks(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($emeka, '+2348031234567');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->work();
        self::reportMail(MailEventKind::HardBounce, $this->deliveryOf($id), 'emeka@example.test');
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);

        $this->as($viewer, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['email']]);
        self::assertSame(403, $this->statusCode());
        $this->as($viewer, 'POST', $this->messages() . '/' . $id . '/try-sms/' . $emeka);
        self::assertSame(403, $this->statusCode());

        self::mockTime(new DateTimeImmutable('2031-01-20T12:00:00+00:00'));
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/try-sms/' . $emeka);
        self::assertSame([409, ErrorCode::EventStateInvalid->type()], [$this->statusCode(), $this->last()['type'] ?? null]);
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['email'], 'guestId' => $emeka]);
        self::assertSame([409, ErrorCode::EventStateInvalid->type()], [$this->statusCode(), $this->last()['type'] ?? null]);
        $this->as($this->owner, 'POST', $this->messages() . '/' . $id . '/resend', ['channels' => ['email']]);
        self::assertSame(409, $this->statusCode());
        $this->as($this->owner, 'PUT', $this->messages() . '/' . $id . '/told/' . $emeka);
        self::assertSame(204, $this->statusCode());
    }

    #[Test]
    public function aMessageSentByTextAloneIsNotNamedEmail(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->changeMobile($emeka, '+2348031234567');
        $this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => ['sms']]);

        $listed = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages())['messages']);
        self::assertSame(['sms'], $listed[0]['channels']);
    }

    #[Test]
    public function allMessagesCountsWhoItReached(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', null);
        $this->delivered(Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']));

        $listed = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages())['messages']);
        self::assertSame([1, 2, false], [$listed[0]['reached'], $listed[0]['deliveries'], $listed[0]['sending']]);
    }

    #[Test]
    public function anAddressAComplaintStoppedIsSkippedOnTheOrganisationsNextSend(): void
    {
        $this->add('Emeka Nwosu', 'Emeka@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'One'])['id']);
        $this->work();
        $this->complain($first);

        $second = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Two'])['id']);

        self::assertSame([['Emeka Nwosu', 'reported_as_spam', null]], $this->states($first));
        self::assertSame([['Emeka Nwosu', 'not_sent', 'complained']], $this->states($second));
    }

    #[Test]
    public function aComplaintOutlivesTheGuestsRemovalAsAKeyedHashOnly(): void
    {
        $guest = $this->add('Emeka Nwosu', 'Emeka@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'One'])['id']);
        $this->work();
        $this->complain($first);
        $this->as($this->owner, 'DELETE', '/api/events/' . $this->eventId . '/guests/' . $guest);
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests/' . $guest . '/erasure');
        self::assertSame(204, $this->statusCode());

        $this->add('Emeka Nwosu', ' emeka@EXAMPLE.test ');
        $this->add('Emeka Other', 'emeka.new@example.test');
        $second = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Two'])['id']);

        self::assertSame([['Emeka Nwosu', 'not_sent', 'complained'], ['Emeka Other', 'queued', null]], $this->states($second));
        $kept = Type\vec(Type\string())->coerce(self::service(Connection::class)->fetchFirstColumn('SELECT address_hash FROM guest_suppressions'));
        self::assertCount(1, $kept);
        self::assertNotSame(\hash('sha256', 'emeka@example.test'), $kept[0]);
    }

    #[Test]
    public function anImportedAddressOnTheSuppressionListStaysOnItAndItsNextMessageIsNotMade(): void
    {
        $guest = $this->add('Emeka Nwosu', 'emeka@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'One'])['id']);
        $this->work();
        $this->complain($first);
        $this->as($this->owner, 'DELETE', '/api/events/' . $this->eventId . '/guests/' . $guest);
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests/' . $guest . '/erasure');
        self::assertSame(204, $this->statusCode());
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Email, 'ada@example.test', GuestSuppressionReason::OptedOut);
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Texts, '+2348031234567', GuestSuppressionReason::OptedOut);
        $kept = self::service(Connection::class)->fetchFirstColumn('SELECT address_hash FROM guest_suppressions ORDER BY address_hash');

        $imported = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests/import', ['rows' => [
            ['row' => 2, 'fullName' => 'Emeka Nwosu', 'email' => 'Emeka@example.test'],
            ['row' => 3, 'fullName' => 'Ada Obi', 'email' => 'ada@example.test'],
            ['row' => 4, 'fullName' => 'Kemi Bello', 'mobile' => ['countryCode' => 'NG', 'number' => '+2348031234567']],
        ], 'file' => 'Guests.xlsx', 'read' => 3], 'import-1');
        self::assertSame(201, $this->statusCode(), Json\encode($imported));
        self::assertSame($kept, self::service(Connection::class)->fetchFirstColumn('SELECT address_hash FROM guest_suppressions ORDER BY address_hash'));

        $second = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Two', 'channels' => ['email', 'sms']])['id']);

        self::assertSame(
            [
                ['Ada Obi', 'not_sent', 'no_address'],
                ['Ada Obi', 'not_sent', 'opted_out'],
                ['Emeka Nwosu', 'not_sent', 'complained'],
                ['Emeka Nwosu', 'not_sent', 'no_address'],
                ['Kemi Bello', 'not_sent', 'no_address'],
                ['Kemi Bello', 'not_sent', 'opted_out'],
            ],
            Vec\sort($this->states($second)),
        );
    }

    #[Test]
    public function theEventsCountsAgreeWithEachMessagesDeliveriesInOneQuery(): void
    {
        $this->add('Kemi Bello', null);
        $this->changeMobile($this->add('Oliver Grant', null), '+447700900123');
        $this->answerTextsWith(new MockResponse('Forbidden', ['http_code' => 403]));
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'One'])['id']);
        $second = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Two', 'channels' => ['sms']])['id']);
        $this->work();
        $states = Vec\map([...$this->states($first), ...$this->states($second)], static fn (array $delivery): string => $delivery[1]);
        $event = self::em()->find(Event::class, $this->eventId) ?? self::fail('no event');

        $counts = self::service(GuestMessageCounts::class)->of($event);

        self::assertSame(1, $counts['bounced']);
        self::assertGreaterThan(0, $counts['notSent']);
        self::assertSame(
            [Iter\count(Vec\filter($states, static fn (string $state): bool => 'bounced' === $state)), Iter\count(Vec\filter($states, static fn (string $state): bool => 'not_sent' === $state))],
            [$counts['bounced'], $counts['notSent']],
        );
    }

    #[Test]
    public function aComplaintOutlivesItsEventsPurge(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'One'])['id']);
        $this->work();
        $this->complain($first);
        $this->as($this->owner, 'DELETE', '/api/events/' . $this->eventId);
        self::service(Connection::class)->executeStatement("UPDATE events SET deleted_at = '2020-01-01' WHERE id = :id", ['id' => $this->eventId]);
        self::em()->clear();
        self::assertSame(1, self::service(Pruner::class)->prune());

        $this->eventId = $this->live('Kemi at forty');
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $second = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Two'])['id']);

        self::assertSame([['Emeka Nwosu', 'not_sent', 'complained']], $this->states($second));
    }

    #[Test]
    public function aBouncingAddressIsSkippedUntilItIsChanged(): void
    {
        $guest = $this->add('Emeka Nwosu', 'emeka@example.test');
        self::service(Connection::class)->executeStatement('UPDATE guests SET email_bouncing_at = NOW() WHERE id = :id', ['id' => $guest]);
        $skipped = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'One'])['id']);
        self::assertSame([['Emeka Nwosu', 'not_sent', 'bouncing']], $this->states($skipped));

        $this->changeEmail($guest, 'fixed@example.test');
        $sent = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Two'])['id']);

        self::assertSame([['Emeka Nwosu', 'queued', null]], $this->states($sent));
    }

    #[Test]
    public function aHardBounceMarksTheGuestBouncingWithItsCodeAndTheNextSendSkipsThem(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'One'])['id']);
        $this->work();

        self::reportMail(MailEventKind::HardBounce, $this->deliveryOf($first), 'emeka@example.test', '5.1.1');
        $second = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Two'])['id']);

        self::assertSame([['Emeka Nwosu', 'bounced', null]], $this->states($first));
        self::assertSame('5.1.1', $this->deliveries($first)[0]['code']);
        self::assertSame([['Emeka Nwosu', 'not_sent', 'bouncing']], $this->states($second));
    }

    #[Test]
    public function aBounceAfterTheAddressChangedLeavesTheNewAddressAlone(): void
    {
        $guest = $this->add('Emeka Nwosu', 'emeka@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'One'])['id']);
        $this->work();
        $this->changeEmail($guest, 'fixed@example.test');

        self::reportMail(MailEventKind::HardBounce, $this->deliveryOf($first), 'emeka@example.test');
        $second = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Two'])['id']);

        self::assertSame([['Emeka Nwosu', 'bounced', null]], $this->states($first));
        self::assertSame('emeka@example.test', $this->deliveries($first)[0]['address']);
        self::assertSame([['Emeka Nwosu', 'queued', null]], $this->states($second));
    }

    #[Test]
    public function anAddressTheProviderReportsBlockedIsNotSentAndNeverBounced(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'One'])['id']);
        $this->work();

        self::reportMail(MailEventKind::Blocked, $this->deliveryOf($first), 'emeka@example.test', '5.1.1');
        $second = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Two'])['id']);

        self::assertSame([['Emeka Nwosu', 'not_sent', 'provider_blocked']], $this->states($first));
        self::assertNull($this->deliveries($first)[0]['code']);
        self::assertSame([['Emeka Nwosu', 'queued', null]], $this->states($second));
    }

    #[Test]
    public function anErasedGuestsDeliveriesLoseTheirAddress(): void
    {
        $guest = $this->add('Emeka Nwosu', 'emeka@example.test', ['Ada Nwosu']);
        $this->send(['audience' => 'all', 'message' => 'One']);

        $this->as($this->owner, 'DELETE', '/api/events/' . $this->eventId . '/guests/' . $guest);
        $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests/' . $guest . '/erasure');

        self::assertSame(204, $this->statusCode());
        self::assertSame(0, (int) self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM notification_deliveries WHERE address IS NOT NULL'));
        self::assertGreaterThan(0, (int) self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM notification_deliveries'));
    }

    #[Test]
    public function aDraftCannotSend(): void
    {
        $draft = $this->draft('Not yet');

        $this->as($this->owner, 'POST', '/api/events/' . $draft . '/messages', ['audience' => 'all', 'message' => 'Hi']);

        self::assertSame(409, $this->statusCode());
    }

    /** @return iterable<string, array{string, int}> */
    public static function finishedAgo(): iterable
    {
        yield 'within 30 days' => ['-29 days', 202];
        yield 'more than 30 days ago' => ['-31 days', 409];
    }

    #[Test]
    #[DataProvider('finishedAgo')]
    public function aFinishedEventSendsFor30Days(string $endedAgo, int $status): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $ended = new DateTimeImmutable('2026-11-21T13:20:00+00:00')->modify($endedAgo);
        self::service(Connection::class)->executeStatement(
            "UPDATE events SET status = 'ended', starts_at = :start, ends_at = :end, ended_at = :end WHERE id = :id",
            ['start' => $ended->modify('-5 hours')->format('Y-m-d H:i:s'), 'end' => $ended->format('Y-m-d H:i:s'), 'id' => $this->eventId],
        );

        $this->send(['audience' => 'all', 'message' => 'Thank you']);

        self::assertSame($status, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function aPausedEventCanSendSoTheHostCanSayWhy(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        self::service(Connection::class)->executeStatement("UPDATE events SET status = 'paused' WHERE id = :id", ['id' => $this->eventId]);

        $this->send(['audience' => 'all', 'message' => 'A short pause']);

        self::assertSame(202, $this->statusCode(), Json\encode($this->last()));
    }

    #[Test]
    public function chooseGuestsListsTheGuestsAToZWithWhyEmailCannotTellSome(): void
    {
        $this->add('Femi Ade', 'femi@example.test', ['Tolu Ade']);
        $this->add('Émile Okoro', null);
        $bouncing = $this->add('Ada Bello', 'ada@example.test');
        self::service(Connection::class)->executeStatement('UPDATE guests SET email_bouncing_at = NOW() WHERE id = :id', ['id' => $bouncing]);

        $guests = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages() . '/guests')['guests']);

        self::assertSame(200, $this->statusCode());
        self::assertSame(
            [['Ada Bello', 'bouncing', 'ada@example.test'], ['Émile Okoro', 'no_address', null], ['Femi Ade', null, 'femi@example.test']],
            Vec\map($guests, static fn (array $guest): array => [$guest['name'], $guest['flag'], $guest['email']]),
        );
    }

    #[Test]
    public function chooseGuestsIsForThoseWhoCanSendAndTheLiveSignalForThoseWhoCanRead(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);

        $this->as($viewer, 'GET', $this->messages() . '/guests');
        self::assertSame(403, $this->statusCode());

        $token = $this->as($viewer, 'POST', $this->messages() . '/subscriptions');
        self::assertSame(200, $this->statusCode());
        self::assertIsString($token['token']);
    }

    #[Test]
    public function aViewerReadsMessagesWithoutAddressesAndCannotSend(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $viewer = $this->member('viewer@ire.events', EventRole::CanView);

        $this->as($viewer, 'POST', $this->messages(), ['audience' => 'all', 'message' => 'Me too']);
        self::assertSame(403, $this->statusCode());

        $shown = Type\dict(Type\string(), Type\mixed())->coerce($this->as($viewer, 'GET', $this->messages() . '/' . $id)['message']);
        self::assertSame(200, $this->statusCode());
        $delivery = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($shown['deliveries'])[0];
        self::assertFalse(Iter\contains_key($delivery, 'address'));
        self::assertSame('queued', $delivery['state']);
    }

    #[Test]
    public function anotherOrganisationsEventIsNotFound(): void
    {
        $stranger = $this->account('stranger@elsewhere.events');
        self::service(OrganisationFounder::class)->found($stranger, 'Elsewhere', 'NG', 'Africa/Lagos');
        self::em()->flush();

        $this->as($stranger, 'GET', $this->messages());

        self::assertSame(404, $this->statusCode());
    }

    #[Test]
    public function aDeletedEventTakesNoSendAndNoCheck(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        self::service(Connection::class)->executeStatement('UPDATE events SET deleted_at = NOW() WHERE id = :id', ['id' => $this->eventId]);
        self::em()->clear();

        $this->send(['audience' => 'all', 'message' => 'Hello']);
        self::assertSame(404, $this->statusCode());
        $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all']);
        self::assertSame(404, $this->statusCode());
        self::assertSame(0, $this->messageCount());
    }

    #[Test]
    public function aMalformedGuestIdIsLeftOutOfTheChoice(): void
    {
        $emeka = $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', 'kemi@example.test');

        $check = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'chosen', 'guestIds' => ['x', $emeka]]);
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame(1, $check['people']);

        $sent = $this->send(['audience' => 'chosen', 'guestIds' => ['x', $emeka], 'message' => 'Hello']);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        self::assertSame([$emeka], Json\decode(Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT chosen_guest_ids FROM guest_messages'))));

        $this->send(['audience' => 'chosen', 'guestIds' => ['x'], 'message' => 'Hello']);
        self::assertSame(422, $this->statusCode());
        self::assertSame(['guestIds'], $this->paths($this->last()['violations'] ?? null));
    }

    #[Test]
    public function aFollowUpJoinsTheConversationOfTheMessageItAnswers(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $second = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'And parking', 'follows' => $first])['id']);
        $third = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'And the gate', 'follows' => $second])['id']);
        self::assertSame(202, $this->statusCode());

        $follows = Dict\from_entries(Vec\map(
            Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages())['messages'] ?? null),
            static fn (array $row): array => [Type\string()->coerce($row['id']), $row['follows']],
        ));
        self::assertSame([$third => $first, $second => $first, $first => null], $follows);

        $this->send(['audience' => 'all', 'message' => 'Lost', 'follows' => '0190c9a5-0000-7000-8000-000000000000']);
        self::assertSame(422, $this->statusCode());
        self::assertSame(['follows'], $this->paths($this->last()['violations'] ?? null));
    }

    #[Test]
    public function aGuestListChangedBetweenTheCheckAndTheSendGoesToWhoeverMatchesWhenItGoes(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $check = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all']);
        $this->add('Kemi Bello', 'kemi@example.test');

        $id = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);

        self::assertSame(1, $check['people']);
        self::assertSame([['Emeka Nwosu', 'queued', null], ['Kemi Bello', 'queued', null]], $this->states($id));
    }

    #[Test]
    public function aFollowUpGoesToWhomTheFirstMessageWentNotToGuestsAddedSince(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->add('Kemi Bello', 'kemi@example.test');

        $followUp = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'And parking', 'follows' => $first])['id']);

        self::assertSame([['Emeka Nwosu', 'queued', null]], $this->states($followUp));
    }

    #[Test]
    public function aGuestPageShowsAFollowUpOnlyWithItsOriginalMessage(): void
    {
        $recipient = $this->add('Ada', 'ada@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $other = $this->add('Bisi', 'bisi@example.test');
        $follow = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'And parking', 'follows' => $first])['id']);

        self::assertSame([[$first, null], [$follow, $first]], $this->pageMessageLinks($recipient));
        self::assertSame([], $this->pageMessageLinks($other));

        // A stale recipient record must not expose a follow-up without its parent.
        self::service(Connection::class)->executeStatement('UPDATE guest_messages SET went_to = ? WHERE id = ?', [Json\encode([$recipient, $other]), $follow]);
        self::em()->clear();
        self::assertSame([], $this->pageMessageLinks($other));
    }

    /** @param list<string> $channels */
    #[Test]
    #[DataProvider('firstMessageChannels')]
    public function aFollowUpOnlyReachesOriginalRecipientsStillOnTheGuestList(array $channels): void
    {
        $removed = $this->add('Kemi Bello', 'kemi@example.test');
        $erased = $this->add('Tunde Ade', 'tunde@example.test');
        $remaining = $this->add('Emeka Nwosu', 'emeka@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello', 'channels' => $channels])['id']);
        self::assertSame(3, $this->shown($first)['followUpRecipients']);

        $guest = '/api/events/' . $this->eventId . '/guests/';
        $this->as($this->owner, 'DELETE', $guest . $removed);
        $this->as($this->owner, 'DELETE', $guest . $erased);
        $this->as($this->owner, 'POST', $guest . $erased . '/erasure');
        self::assertSame(204, $this->statusCode());
        $this->add('Ada Okeke', 'ada@example.test');

        $shown = $this->shown($first);
        self::assertSame([3, 1, false], [$shown['people'], $shown['followUpRecipients'], $shown['noRecipientsLeft']]);
        self::assertSame(1, $this->listed()['deliveries']);

        $input = ['audience' => 'all', 'message' => 'And parking', 'follows' => $first];
        $followUp = Type\string()->coerce($this->send($input)['id']);
        self::assertSame(202, $this->statusCode());
        self::assertSame(1, $this->shown($followUp)['people']);
        self::assertSame([['Emeka Nwosu', 'queued', null]], $this->states($followUp));

        $this->as($this->owner, 'DELETE', $guest . $remaining);
        $shown = $this->shown($first);
        self::assertSame([3, 0, true], [$shown['people'], $shown['followUpRecipients'], $shown['noRecipientsLeft']]);

        $connection = self::service(Connection::class);
        $deliveries = $connection->fetchOne('SELECT COUNT(*) FROM notification_deliveries');
        $scheduled = $connection->fetchOne('SELECT COUNT(*) FROM scheduled_notifications');
        $refused = $this->as($this->owner, 'POST', $this->messages() . '/check', $input);
        self::assertSame(409, $this->statusCode());
        self::assertSame('no_follow_up_recipients', $refused['reason']);

        foreach ([[], ['goes' => 'countdown']] as $timing) {
            $refused = $this->send([...$input, ...$timing]);
            self::assertSame(409, $this->statusCode());
            self::assertSame('no_follow_up_recipients', $refused['reason']);
            self::assertSame('There is nobody left to send a follow-up to.', $refused['detail']);
        }

        self::assertSame(2, $this->messageCount());
        self::assertSame($deliveries, $connection->fetchOne('SELECT COUNT(*) FROM notification_deliveries'));
        self::assertSame($scheduled, $connection->fetchOne('SELECT COUNT(*) FROM scheduled_notifications'));
    }

    /** @return iterable<string, array{list<string>}> */
    public static function firstMessageChannels(): iterable
    {
        yield 'email' => [['email']];
        yield 'only on their pages' => [[]];
    }

    #[Test]
    public function aFollowUpsCheckCountsWhomTheFirstMessageWentNotGuestsAddedSince(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $first = Type\string()->coerce($this->send(['audience' => 'all', 'message' => 'Hello'])['id']);
        $this->add('Kemi Bello', 'kemi@example.test');

        $check = $this->as($this->owner, 'POST', $this->messages() . '/check', ['audience' => 'all', 'follows' => $first]);

        self::assertSame(1, $check['people']);
        self::assertSame(1, $check['toldByEmail']);
    }

    #[Test]
    public function everySendIsAudited(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->send(['audience' => 'all', 'message' => 'Hello']);

        self::assertSame(1, (int) self::service(Connection::class)->fetchOne("SELECT COUNT(*) FROM audit_entries WHERE action = 'guest_message.sent'"));
    }

    #[Test]
    public function aRetryWithTheSameKeyAnswersAsTheFirstSendAndSendsNothingTwice(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->add('Kemi Bello', null);
        $first = $this->as($this->owner, 'POST', $this->messages(), ['audience' => 'all', 'message' => 'Dinner starts at seven.'], 'try-7f3a');
        $this->add('Tolu Ade', 'tolu@example.test');

        $again = $this->as($this->owner, 'POST', $this->messages(), ['audience' => 'all', 'message' => 'Dinner starts at seven.'], 'try-7f3a');

        self::assertSame(202, $this->statusCode(), Json\encode($again));
        self::assertSame($first, $again);
        self::assertSame(1, $this->messageCount());
        self::assertSame([['Emeka Nwosu', 'queued', null], ['Kemi Bello', 'not_sent', 'no_address']], $this->states(Type\string()->coerce($first['id'])));
    }

    #[Test]
    public function theSameKeyOnADifferentMessageIsRefusedAndNothingIsSent(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $this->as($this->owner, 'POST', $this->messages(), ['audience' => 'all', 'message' => 'Dinner starts at sevn.'], 'try-7f3a');

        $again = $this->as($this->owner, 'POST', $this->messages(), ['audience' => 'all', 'message' => 'Dinner starts at seven.'], 'try-7f3a');

        self::assertSame(422, $this->statusCode(), Json\encode($again));
        self::assertSame(1, $this->messageCount());
    }

    #[Test]
    public function anotherKeySendsAgain(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $this->as($this->owner, 'POST', $this->messages(), ['audience' => 'all', 'message' => 'Hello'], 'one');
        $this->as($this->owner, 'POST', $this->messages(), ['audience' => 'all', 'message' => 'Hello'], 'two');

        self::assertSame(2, $this->messageCount());
    }

    #[Test]
    public function aKeyIsTheSendersOwn(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');
        $planner = $this->member('planner@ire.events', EventRole::CanEdit);

        $this->as($this->owner, 'POST', $this->messages(), ['audience' => 'all', 'message' => 'Hello'], 'same');
        $this->as($planner, 'POST', $this->messages(), ['audience' => 'all', 'message' => 'Hello'], 'same');

        self::assertSame(202, $this->statusCode());
        self::assertSame(2, $this->messageCount());
    }

    #[Test]
    public function aKeyOver100CharactersIsRefusedAndNothingIsSent(): void
    {
        $this->add('Emeka Nwosu', 'emeka@example.test');

        $this->as($this->owner, 'POST', $this->messages(), ['audience' => 'all', 'message' => 'Hello'], Str\repeat('k', 101));

        self::assertSame(400, $this->statusCode());
        self::assertSame(0, $this->messageCount());
    }

    /**
     * @param array<string, mixed> $body
     *
     * @return array<string, mixed>
     */
    private function send(array $body): array
    {
        return $this->as($this->owner, 'POST', $this->messages(), $body);
    }

    /** @return array<string, mixed> */
    private function attempt(User $by, string $key): array
    {
        return $this->as($by, 'POST', $this->messages() . '/attempts', ['key' => $key, 'pressedAt' => '2026-11-21T13:20:00.000+00:00']);
    }

    /** Whether it gave up waiting for a lock. */
    private function waitsOut(Closure $call): bool
    {
        try {
            $call();
        } catch (DriverException $exception) {
            if ('55P03' === $exception->getSQLState()) {
                return true;
            }

            throw $exception;
        }

        return false;
    }

    /** @return list<mixed> */
    private function attemptsListed(User $by): array
    {
        $rows = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($by, 'GET', $this->messages())['messages']);

        return Vec\map($rows, static fn (array $row): mixed => $row['attempt'] ?? null);
    }

    /** @return list<array{delivery: string, recipient: Recipient, notification: RenderedNotification}> */
    private function toGuests(): array
    {
        return Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => NotificationAudienceKind::Guest === $sent['recipient']->kind);
    }

    private function answerTextsWith(MockResponse ...$answers): void
    {
        self::service(AnsweringTextMessageSender::class)->answerWith(...$answers);
    }

    private function attempts(string $messageId): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT attempts FROM notification_deliveries WHERE source_id = :id', ['id' => $messageId]));
    }

    private function deliveryOf(string $messageId, ?string $to = null): string
    {
        return Type\string()->coerce(null === $to
            ? self::service(Connection::class)->fetchOne('SELECT id FROM notification_deliveries WHERE source_id = :id', ['id' => $messageId])
            : self::service(Connection::class)->fetchOne('SELECT id FROM notification_deliveries WHERE source_id = :id AND address = :to', ['id' => $messageId, 'to' => $to]));
    }

    /** Hands the message over, then the mail provider reports Emeka's email delivered. */
    private function delivered(string $messageId): void
    {
        $this->work();
        $delivery = Type\string()->coerce(self::service(Connection::class)->fetchOne("SELECT id FROM notification_deliveries WHERE source_id = :id AND channel = 'email' AND address = 'emeka@example.test'", ['id' => $messageId]));
        self::reportMail(MailEventKind::Delivered, $delivery, 'emeka@example.test');
    }

    private function complain(string $messageId): void
    {
        self::reportMail(MailEventKind::Complaint, $this->deliveryOf($messageId), 'emeka@example.test');
    }

    /** A staff contract saved now; one whose last day has passed has also been returned to Free. */
    private function contracted(string $startsOn, string $endsOn): void
    {
        self::em()->clear();
        $subscription = self::service(SubscriptionRepository::class)->findCurrentOf($this->organisation->getId());
        $account = $subscription->getBillingAccount();
        $contract = new Contract(
            $subscription->getOrganisation(),
            $account,
            $subscription->getCatalogueVersion(),
            new DateTimeImmutable($startsOn),
            new DateTimeImmutable($endsOn),
            249000,
            $account->getCurrency(),
            null,
            null,
            PaymentTerms::Net30,
            null,
            ['finance@ire.events'],
            $this->owner->getId(),
            'Ana Lima',
            'Agreed with Funmi.',
        );
        self::em()->persist($contract);
        self::em()->flush();
        self::service(ContractTerms::class)->start($contract);

        if (new DateTimeImmutable($endsOn) < new DateTimeImmutable('2026-11-21')) {
            self::service(ContractTerms::class)->end($contract);
        }

        self::em()->clear();
    }

    private function reportText(string $messageId, string $status): void
    {
        $sid = Type\string()->coerce(self::service(Connection::class)->fetchOne('SELECT provider_message_id FROM notification_deliveries WHERE source_id = ?', [$messageId]));
        $fields = ['MessageSid' => $sid, 'MessageStatus' => $status];
        $signature = self::service(TwilioSignature::class);
        $path = '/api/webhooks/sms/status';
        $this->client->request('POST', $path, $fields, [], ['HTTP_X_TWILIO_SIGNATURE' => $signature->of($signature->url($path), $fields, TextPayer::Organisation)]);
        self::assertSame(204, $this->statusCode());
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }
    }

    private function signalsWhileWorking(): int
    {
        $hub = self::service(RecordingHub::class);
        $hub->published = [];
        $this->work();

        return Iter\count(Vec\filter($hub->published, fn (Update $update): bool => ['events/' . $this->eventId . '/messages'] === $update->getTopics()));
    }

    /** @return list<array{0: ?string, 1: string, 2: ?string}> */
    private function states(string $id): array
    {
        return Vec\map($this->deliveries($id), static fn (array $delivery): array => [
            Type\nullable(Type\string())->coerce($delivery['name']),
            Type\string()->coerce($delivery['state']),
            Type\nullable(Type\string())->coerce($delivery['reason']),
        ]);
    }

    /** @return list<array<string, mixed>> */
    private function deliveries(string $id): array
    {
        $shown = Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->messages() . '/' . $id)['message'] ?? null);

        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($shown['deliveries']);
    }

    /** @return array<string, mixed> */
    private function shown(string $id): array
    {
        return Type\dict(Type\string(), Type\mixed())->coerce($this->as($this->owner, 'GET', $this->messages() . '/' . $id)['message'] ?? null);
    }

    /** @return array<string, mixed> the newest message as All messages lists it */
    private function listed(): array
    {
        return Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as($this->owner, 'GET', $this->messages())['messages'])[0];
    }

    /** @return list<string> */
    private function paths(mixed $violations): array
    {
        return Vec\map(Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($violations), static fn (array $violation): string => Type\string()->coerce($violation['propertyPath']));
    }

    private function messageCount(): int
    {
        return (int) self::service(Connection::class)->fetchOne('SELECT COUNT(*) FROM guest_messages');
    }

    /** @param list<string> $companions */
    private function add(string $name, ?string $email, array $companions = []): string
    {
        $body = $this->as($this->owner, 'POST', '/api/events/' . $this->eventId . '/guests', [
            'fullName' => $name,
            'email' => $email,
            'companions' => Vec\map($companions, static fn (string $companion): array => ['fullName' => $companion]),
        ]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));

        return Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];
    }

    private function changeEmail(string $guestId, string $email): void
    {
        self::em()->clear();
        $guest = self::em()->find(Guest::class, $guestId) ?? self::fail('no guest');
        $guest->setEmail($email);
        self::em()->flush();
    }

    private function changeMobile(string $guestId, string $mobile): void
    {
        self::em()->clear();
        $guest = self::em()->find(Guest::class, $guestId) ?? self::fail('no guest');
        $guest->setMobile($mobile);
        self::em()->flush();
    }

    /**
     * @param array<string, string> $numbers each guest's mobile, by name, added in this order
     *
     * @return list<string>
     */
    private function textedGuests(array $numbers): array
    {
        $ids = [];

        foreach ($numbers as $name => $number) {
            $id = $this->add($name, null);
            $this->changeMobile($id, $number);
            $ids[] = $id;
        }

        return $ids;
    }

    private function textCost(string $guestId, int $perPart): int
    {
        return Type\int()->coerce($this->smsPreview($guestId)['parts']) * $perPart;
    }

    /** @return list<array{0: ?string, 1: string, 2: ?string}> Waiting for credits, as its rows read: who, the channel and the message */
    private function waiting(): array
    {
        $held = Type\vec(Type\shape(['guestName' => Type\nullable(Type\string()), 'channel' => Type\string(), 'messageId' => Type\nullable(Type\string())], true))->coerce($this->as($this->owner, 'GET', $this->messages() . '/waiting')['held'] ?? null);

        return Vec\map($held, static fn (array $row): array => [$row['guestName'], $row['channel'], $row['messageId']]);
    }

    private function setCredits(int $credits): void
    {
        self::em()->getConnection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    private function creditsFree(): int
    {
        return Type\int()->coerce(self::em()->getConnection()->fetchOne(
            'SELECT credit_balance - credits_held FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    /** @return list<array{string, ?string}> */
    private function pageMessageLinks(string $guest): array
    {
        $this->client->jsonRequest('POST', '/api/guest-links/page', ['token' => $this->pageToken($guest)]);
        self::assertSame(200, $this->statusCode());
        $entries = Type\vec(Type\shape(['id' => Type\string(), 'follows' => Type\nullable(Type\string())], true))->coerce($this->last()['hostMessages'] ?? null);

        return Vec\map($entries, static fn (array $entry): array => [$entry['id'], $entry['follows']]);
    }

    private function pageToken(string $guest): string
    {
        $link = $this->as($this->owner, 'GET', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link');

        return Str\after(Type\string()->coerce($link['url'] ?? null), '/i/') ?? self::fail('no token');
    }

    private function messages(): string
    {
        return '/api/events/' . $this->eventId . '/messages';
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

    private function account(string $address): User
    {
        $user = self::service(UserRegistrar::class)->register($address, 'Person', self::PASSWORD)->user;
        self::onboard($user, withOrganisation: false);

        return $user;
    }

    private function member(string $address, EventRole $on): User
    {
        $user = $this->account($address);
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
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
