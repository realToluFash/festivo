<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Billing\Meter\UsageMeter;
use App\Domain\Guest\Link\InvitationLinks;
use App\Domain\Messaging\ChangeNotices\ChangeLine;
use App\Domain\Messaging\ChangeNotices\ChangeNoticeWording;
use App\Domain\Messaging\ChangeNotices\ToldDetails;
use App\Domain\Messaging\GuestMessages\GuestSuppressions;
use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Messaging\Sms\Model\SmsFrom;
use App\Domain\Messaging\Sms\PlainPunctuation;
use App\Domain\Messaging\Sms\SmsMeteredUse;
use App\Domain\Messaging\Sms\SmsSegmentCounter;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Domain\Messaging\Webhook\WhatsAppStatusWebhook;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\Guest;
use App\Entity\GuestMessage;
use App\Entity\MealAnswer;
use App\Entity\Membership;
use App\Entity\MenuCourse;
use App\Entity\MenuDish;
use App\Entity\Organisation;
use App\Entity\Role;
use App\Entity\User;
use App\Enum\ErrorCode;
use App\Enum\EventRole;
use App\Enum\GuestChannel;
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\GuestSuppressionReason;
use App\Enum\MealAnswerKind;
use App\Enum\MembershipStatus;
use App\Enum\NotificationAudienceKind;
use App\Enum\NotificationDeliveryStatus;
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
use Psl\Dict;
use Psl\Iter;
use Psl\Json;
use Psl\Math;
use Psl\SecureRandom;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use SensitiveParameter;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;
use Symfony\Component\Uid\Uuid;
use Symfony\Contracts\Translation\TranslatorInterface;

/** sc-4330: a change guests rely on is offered to the guests it affects, never sent by itself, and nobody is told the same change twice. */
final class ChangeNoticesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;
    use PutsPeopleOnEvents;

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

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
        $this->organisation = self::service(OrganisationFounder::class)->found($this->owner, 'Ìrè Events', 'GB', 'Europe/London');
        self::em()->flush();
        $this->setCredits(100000);
        $this->eventId = $this->live('Amara’s wedding');
    }

    #[Test]
    public function aStartTimeAndAVenueSavedApartAreOneMessageALineEachInTheCopysOrder(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        self::assertSame([['kind' => 'startTime', 'guests' => 1], ['kind' => 'venueAdded', 'guests' => 1]], $this->untold()['items']);
        $check = $this->check();
        self::assertSame(['The start time is now 17:30 (was 16:00).', 'The venue is now Eko Hall.'], Vec\map(Type\vec(Type\shape(['line' => Type\string()], true))->coerce($check['items'] ?? null), static fn (array $item): string => $item['line']));
        self::assertSame(1, $check['toldByEmail'] ?? null);
        self::assertSame('Ada', $check['name'] ?? null, 'one guest is named, so the title reads Tell Ada?');

        $sent = $this->tell('Bring an umbrella.');
        $this->work();

        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $email = self::to($this->emails(), 'ada@example.test');
        self::assertSame('Changed: Amara’s wedding', $email->subject);
        self::assertStringContainsString("The start time is now 17:30 (was 16:00).\nThe venue is now Eko Hall.", $email->body);
        self::assertStringNotContainsString('umbrella', $email->body);
        $text = $this->textTo('+447700900123');
        self::assertStringStartsWith("Funmi Adeyemi: Changed: Amara's wedding\nThe start time is now 17:30 (was 16:00).\nThe venue is now Eko Hall.\nYour page: ", $text);
        self::assertMatchesRegularExpression('~\nYour page: https://app\.soirely\.test/i/\S+\nReply STOP to opt out\.\z~', $text);
        self::assertStringNotContainsString('umbrella', $text);
        self::assertSame([], $this->untold()['items'], 'told, the banner is gone');
        self::assertSame('change', $this->guestMessageKind($ada));

        $details = $this->as('GET', '/api/events/' . $this->eventId . '/messages/' . Type\string()->coerce($sent['id'] ?? null));
        $receipt = Type\dict(Type\string(), Type\mixed())->coerce($details['message'] ?? null);
        self::assertSame([
            'title' => 'Changed: Amara’s wedding',
            'openYourPage' => 'Open your page',
            'items' => [
                ['kind' => 'startTime', 'guests' => 1, 'line' => 'The start time is now 17:30 (was 16:00).'],
                ['kind' => 'venueAdded', 'guests' => 1, 'line' => 'The venue is now Eko Hall.'],
            ],
            'guests' => 1,
        ], $receipt['changePreview'] ?? null);
        self::assertSame(['kind' => 'startTime', 'name' => 'Ada', 'mixed' => false], $receipt['changeAudience'] ?? null);
    }

    #[Test]
    public function aSendScopedToOneFieldLeavesOtherChangesUntold(): void
    {
        $this->invited('Ada', 'ada@example.test');
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null], 'startsAt' => '2026-12-12T17:30']);

        $path = '/api/events/' . $this->eventId . '/notices';
        $check = $this->as('POST', $path, ['kind' => 'startTime']);
        self::assertSame(['startTime'], Vec\map(Type\vec(Type\shape(['kind' => Type\string()], true))->coerce($check['items'] ?? null), static fn (array $item): string => $item['kind']));
        $this->as('POST', $path, ['kind' => 'startTime', 'confirm' => true], 'tell-time');
        self::assertSame(202, $this->statusCode());
        self::assertSame(['allTold' => true], $this->as('POST', $path, ['kind' => 'startTime', 'confirm' => true], 'repeat-time'));
        self::assertSame([['kind' => 'venueAdded', 'guests' => 1]], $this->untold()['items']);

        $this->work();
        $email = self::to($this->emails(), 'ada@example.test');
        self::assertStringContainsString('The start time is now 17:30 (was 16:00).', $email->body);
        self::assertStringNotContainsString('Eko Hall', $email->body);
    }

    #[Test]
    public function aMixedAudienceGetsOnlyItsOwnChangesAndTheQuoteMatchesItsTexts(): void
    {
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $this->tell(null);
        $this->work();

        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);
        $this->invited('Bisi', 'bisi@example.test', '+2348031234567');
        $this->act('pause');

        self::assertSame([['kind' => 'venueAdded', 'guests' => 1], ['kind' => 'paused', 'guests' => 2]], $this->untold()['items']);
        $before = $this->creditBalance();
        $check = $this->check();
        self::assertSame(2, $check['toldByEmail'] ?? null);
        self::assertSame(2, $check['toldByTexts'] ?? null);
        $credits = Type\shape(['used' => Type\int(), 'after' => Type\int()])->coerce($check['credits'] ?? null);
        self::assertGreaterThan(0, $credits['used']);

        $this->tell(null);
        $this->work();

        $emails = $this->emails();
        self::assertCount(3, $emails);
        $adaEmail = self::to(Vec\drop($emails, 1), 'ada@example.test');
        self::assertSame('Changed: Amara’s wedding', $adaEmail->subject);
        self::assertStringContainsString("New venue\nThe venue is now Eko Hall.\nPaused\n", $adaEmail->body);
        $bisiEmail = self::to($emails, 'bisi@example.test');
        self::assertSame('Paused: Amara’s wedding', $bisiEmail->subject);
        self::assertStringContainsString('Amara’s wedding is paused for now.', $bisiEmail->body);
        self::assertStringNotContainsString('Eko Hall', $bisiEmail->body);

        $ada = $this->textsTo('+447700900123')[1] ?? self::fail('No change text for Ada');
        self::assertMatchesRegularExpression("~\AFunmi Adeyemi: Changed: Amara's wedding\nYour page: https://app\.soirely\.test/i/\S+\z~", $ada);
        $bisi = $this->textTo('+2348031234567');
        self::assertStringContainsString("Amara's wedding is paused for now.", $bisi);
        self::assertStringNotContainsString('Eko Hall', $bisi);
        self::assertMatchesRegularExpression('~\nYour page: https://app\.soirely\.test/i/\S+\nStop texts: https://app\.soirely\.test/your-messages/texts#\S+\z~', $bisi);
        $after = $this->creditBalance();
        self::assertSame(['used' => $before - $after, 'after' => $after], $credits);
    }

    #[Test]
    public function aLinkReplacedBeforeAVenueChangeAppearsFirstInAMixedNotice(): void
    {
        $ada = $this->invited('Dr. Ada Obi', 'ada@example.test');
        $this->invited('Bisi', 'bisi@example.test');
        $this->as('POST', '/api/events/' . $this->eventId . '/guests/' . $ada . '/link/replace');
        self::assertSame(204, $this->statusCode());
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);

        self::assertSame([['kind' => 'link', 'guests' => 1], ['kind' => 'venueAdded', 'guests' => 2]], $this->untold()['items']);
        $check = Type\shape(['items' => Type\vec(Type\shape(['name' => Type\optional(Type\string())], true))], true)->coerce($this->check());
        self::assertSame(['Dr. Ada Obi', null], Vec\map($check['items'], static fn (array $item): ?string => $item['name'] ?? null));

        $sent = $this->tell(null);
        $id = Type\string()->coerce($sent['id'] ?? null);
        $path = '/api/events/' . $this->eventId . '/messages';
        $list = $this->as('GET', $path);
        $rows = Type\vec(Type\shape(['id' => Type\string(), 'changeAudience' => Type\optional(Type\mixed())], true))->coerce($list['messages'] ?? null);
        $row = Iter\first(Vec\filter($rows, static fn (array $item): bool => $item['id'] === $id));
        self::assertSame(['kind' => 'link', 'name' => null, 'mixed' => true], $row['changeAudience'] ?? null);
        $details = $this->as('GET', $path . '/' . $id);
        $receipt = Type\dict(Type\string(), Type\mixed())->coerce($details['message'] ?? null);
        $preview = Type\shape(['title' => Type\string(), 'items' => Type\vec(Type\shape(['kind' => Type\string(), 'guests' => Type\int(), 'name' => Type\optional(Type\string())], true))], true)->coerce($receipt['changePreview'] ?? null);
        self::assertSame('Changed: Amara’s wedding', $preview['title']);
        self::assertSame(['link', 'venueAdded'], Vec\map($preview['items'], static fn (array $item): string => $item['kind']));
        self::assertSame([1, 2], Vec\map($preview['items'], static fn (array $item): int => $item['guests']));
        self::assertSame(['Dr. Ada Obi', null], Vec\map($preview['items'], static fn (array $item): ?string => $item['name'] ?? null));
        $this->work();

        $ada = self::to($this->emails(), 'ada@example.test')->body;
        self::assertMatchesRegularExpression('~New link\n[^\n]+\nNew venue\nThe venue is now Eko Hall\.~', $ada);
        self::assertStringNotContainsString('Your old link no longer works.', self::to($this->emails(), 'bisi@example.test')->body);
    }

    #[Test]
    #[DataProvider('changeAudienceHistory')]
    public function aMixedReceiptKeepsItsAudienceCountsWhenAGuestLeaves(?array $savedCounts, array $expected): void
    {
        $ada = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $bisi = $this->invited('Bisi', 'bisi@example.test');
        $this->edit(['startsAt' => '2026-12-13T16:00', 'endsAt' => '2026-12-13T23:00']);
        $this->invited('Chi', 'chi@example.test');
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);

        $check = $this->check();
        self::assertSame(3, $check['guests'] ?? null);
        $itemCounts = static function (mixed $items): array {
            $items = Type\vec(Type\shape(['kind' => Type\string(), 'guests' => Type\nullable(Type\int())], true))->coerce($items);

            return Dict\from_entries(Vec\map($items, static fn (array $item): array => [$item['kind'], $item['guests']]));
        };
        $original = ['date' => 2, 'venueAdded' => 3];
        self::assertSame($original, $itemCounts($check['items'] ?? null));
        $id = Type\string()->coerce($this->tell(null)['id'] ?? null);
        $connection = self::service(Connection::class);
        self::assertSame($original, Dict\select_keys(
            Type\dict(Type\string(), Type\int())->coerce(Json\decode(Type\string()->coerce($connection->fetchOne('SELECT change_audience_counts FROM guest_messages WHERE id = :id', ['id' => $id])))),
            Vec\keys($original),
        ));
        if ($savedCounts !== $original) {
            $connection->update('guest_messages', ['change_audience_counts' => null === $savedCounts ? null : Json\encode($savedCounts)], ['id' => $id]);
            self::em()->clear();
        }

        $path = '/api/events/' . $this->eventId . '/messages/' . $id;
        $receipt = $this->as('GET', $path);
        self::assertSame($expected, $itemCounts($receipt['message']['changePreview']['items'] ?? null));
        self::assertTrue($receipt['message']['changeAudience']['mixed'] ?? null);

        foreach ([$ada, $bisi] as $guest) {
            $this->as('DELETE', '/api/events/' . $this->eventId . '/guests/' . $guest);
            self::assertSame(204, $this->statusCode());
        }
        self::em()->clear();
        $receipt = $this->as('GET', $path);
        self::assertSame($expected, $itemCounts($receipt['message']['changePreview']['items'] ?? null));
        self::assertSame(3, $receipt['message']['people'] ?? null);
        $rows = Type\vec(Type\shape(['id' => Type\string(), 'people' => Type\nullable(Type\int()), 'deliveries' => Type\int()], true))->coerce($this->as('GET', '/api/events/' . $this->eventId . '/messages')['messages'] ?? null);
        $row = Iter\first(Vec\filter($rows, static fn (array $message): bool => $message['id'] === $id)) ?? self::fail('No sent change row');
        self::assertSame(3, $row['people']);
        self::assertSame(1, $row['deliveries']);
    }

    /** @return iterable<string, array{?array<string, int>, array<string, int|null>}> */
    public static function changeAudienceHistory(): iterable
    {
        yield 'a new send' => [['date' => 2, 'venueAdded' => 3], ['date' => 2, 'venueAdded' => 3]];
        yield 'a complete legacy snapshot' => [null, ['date' => 2, 'venueAdded' => 3]];
        yield 'a partial historical count' => [['venueAdded' => 3], ['date' => null, 'venueAdded' => 3]];
    }

    #[Test]
    public function linkReplacementsForDifferentGuestsHaveAMixedAudience(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test');
        $bisi = $this->invited('Bisi', 'bisi@example.test');
        foreach ([$ada, $bisi] as $guest) {
            $this->as('POST', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link/replace');
            self::assertSame(204, $this->statusCode());
        }

        $linkItems = Type\vec(Type\shape(['kind' => Type\string(), 'guests' => Type\int(), 'name' => Type\optional(Type\string())], true));
        $check = $linkItems->coerce($this->check()['items'] ?? null);
        self::assertSame(['link'], Vec\map($check, static fn (array $item): string => $item['kind']));
        self::assertSame([2], Vec\map($check, static fn (array $item): int => $item['guests']));
        self::assertArrayNotHasKey('name', $check[0]);

        $id = Type\string()->coerce($this->tell(null)['id'] ?? null);
        $details = $this->as('GET', '/api/events/' . $this->eventId . '/messages/' . $id);
        $receipt = Type\dict(Type\string(), Type\mixed())->coerce($details['message'] ?? null);
        self::assertSame(['kind' => 'link', 'name' => null, 'mixed' => true], $receipt['changeAudience'] ?? null);
        $preview = Type\shape(['items' => $linkItems], true)->coerce($receipt['changePreview'] ?? null);
        self::assertSame($check, $preview['items']);
    }

    #[Test]
    public function guestDetailsFollowTheNewestLinkReplacementThroughACombinedSend(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test');
        $bisi = $this->invited('Bisi', 'bisi@example.test');
        $guestPath = '/api/events/' . $this->eventId . '/guests/';

        self::assertNull($this->linkReplacement($ada));
        foreach ([$ada, $bisi] as $guest) {
            $this->as('POST', $guestPath . $guest . '/link/replace');
            self::assertSame(204, $this->statusCode());
            self::assertSame(['at' => '2026-11-21T13:20:00+00:00', 'notice' => 'unsent'], $this->linkReplacement($guest));
        }

        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        self::assertSame(['at' => '2026-11-21T13:20:00+00:00', 'notice' => 'pending'], $this->linkReplacement($ada));

        self::mockTime(new DateTimeImmutable('2026-11-21T13:21:00+00:00'));
        $this->as('POST', $guestPath . $ada . '/link/replace');
        self::assertSame(204, $this->statusCode());
        $this->work();

        self::assertSame(['at' => '2026-11-21T13:21:00+00:00', 'notice' => 'unsent'], $this->linkReplacement($ada));
        self::assertSame(['at' => '2026-11-21T13:20:00+00:00', 'notice' => 'sent'], $this->linkReplacement($bisi));

        $this->as('POST', '/api/events/' . $this->eventId . '/notices/dismiss');
        self::assertSame(['at' => '2026-11-21T13:21:00+00:00', 'notice' => 'unsent'], $this->linkReplacement($ada));
    }

    #[Test]
    #[DataProvider('linkNoticeDeliveryOutcomes')]
    public function linkNoticeStatusCombinesTheGuestsChannelOutcomes(
        NotificationDeliveryStatus $email,
        NotificationDeliveryStatus $sms,
        string $notice,
    ): void {
        $guest = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->replaceGuestLink($guest);
        $result = $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $id = Type\string()->coerce($result['id'] ?? null);

        $connection = self::service(Connection::class);
        foreach (['email' => $email, 'sms' => $sms] as $channel => $status) {
            self::assertSame(1, $connection->update('notification_deliveries', ['status' => $status->value], [
                'source_id' => $id,
                'recipient_id' => $guest,
                'channel' => $channel,
            ]));
        }

        self::assertSame(['at' => '2026-11-21T13:20:00+00:00', 'notice' => $notice], $this->linkReplacement($guest));
    }

    /** @return iterable<string, array{NotificationDeliveryStatus, NotificationDeliveryStatus, string}> */
    public static function linkNoticeDeliveryOutcomes(): iterable
    {
        yield 'sent and waiting' => [NotificationDeliveryStatus::Sent, NotificationDeliveryStatus::Pending, 'sent'];
        yield 'failed and sent' => [NotificationDeliveryStatus::Failed, NotificationDeliveryStatus::Sent, 'sent'];
        yield 'failed and waiting' => [NotificationDeliveryStatus::Failed, NotificationDeliveryStatus::Pending, 'pending'];
        yield 'both failed' => [NotificationDeliveryStatus::Failed, NotificationDeliveryStatus::Failed, 'notSent'];
    }

    #[Test]
    public function aGuestWithoutAUsableChannelHasAnUnsuccessfulNoticeInACombinedSend(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test');
        $bisi = $this->invited('Bisi', 'bisi@example.test');
        (self::em()->find(Guest::class, $ada) ?? self::fail('No guest'))->setEmail(null);
        self::em()->flush();
        $this->replaceGuestLink($ada);
        $this->replaceGuestLink($bisi);
        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();

        self::assertSame(['at' => '2026-11-21T13:20:00+00:00', 'notice' => 'notSent'], $this->linkReplacement($ada));
        self::assertSame(['at' => '2026-11-21T13:20:00+00:00', 'notice' => 'sent'], $this->linkReplacement($bisi));
    }

    #[Test]
    public function olderReplacementsUsePendingNoticesAndOnlyMessagesFromAfterTheReplacement(): void
    {
        $guest = $this->invited('Ada', 'ada@example.test');
        $this->replaceGuestLinkWithoutNoticeTracking($guest);
        self::assertSame(['at' => '2026-11-21T13:20:00+00:00', 'notice' => 'unsent'], $this->linkReplacement($guest));

        self::mockTime(new DateTimeImmutable('2026-11-21T13:20:01+00:00'));
        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();
        self::assertSame(['at' => '2026-11-21T13:20:00+00:00', 'notice' => 'sent'], $this->linkReplacement($guest));

        self::mockTime(new DateTimeImmutable('2026-11-21T13:21:00+00:00'));
        $this->replaceGuestLinkWithoutNoticeTracking($guest);
        $this->as('POST', '/api/events/' . $this->eventId . '/notices/dismiss');
        self::assertSame(['at' => '2026-11-21T13:21:00+00:00', 'notice' => 'unknown'], $this->linkReplacement($guest));
    }

    #[Test]
    public function aSingleGuestChangeKeepsItsAudienceThroughRemovalRestorationAndErasure(): void
    {
        $name = 'Dr. Ada Obi';
        $guest = $this->invited($name, 'ada@example.test', '+447700900123');
        $guestPath = '/api/events/' . $this->eventId . '/guests/' . $guest;
        $this->as('POST', $guestPath . '/link/replace');
        self::assertSame(204, $this->statusCode());
        $id = Type\string()->coerce($this->tell(null)['id'] ?? null);
        $this->work();

        $messages = '/api/events/' . $this->eventId . '/messages';
        $row = function () use ($messages, $id): array {
            $rows = Type\vec(Type\shape(['id' => Type\string(), 'changeAudience' => Type\optional(Type\mixed()), 'people' => Type\nullable(Type\int()), 'deliveries' => Type\int(), 'channels' => Type\vec(Type\string())], true))->coerce($this->as('GET', $messages)['messages'] ?? null);

            return Iter\first(Vec\filter($rows, static fn (array $message): bool => $message['id'] === $id)) ?? self::fail('No sent change row');
        };
        $named = ['kind' => 'link', 'name' => $name, 'mixed' => false];
        $gone = ['kind' => 'link', 'name' => null, 'mixed' => false, 'gone' => true];
        self::assertSame($named, $row()['changeAudience'] ?? null);

        $this->as('DELETE', $guestPath);
        self::assertSame(204, $this->statusCode());
        self::assertSame($gone, $row()['changeAudience'] ?? null);
        self::assertSame(1, $row()['people']);

        $this->as('DELETE', $guestPath . '/removal');
        self::assertSame(200, $this->statusCode());
        self::assertSame($named, $row()['changeAudience'] ?? null);

        $this->as('DELETE', $guestPath);
        self::assertSame(204, $this->statusCode());
        $this->as('POST', $guestPath . '/erasure');
        self::assertSame(204, $this->statusCode());
        $erased = $row();
        self::assertSame($gone, $erased['changeAudience'] ?? null);
        self::assertSame(1, $erased['people']);
        self::assertSame(0, $erased['deliveries']);
        self::assertSame(['email', 'sms'], $erased['channels']);
        $receipt = $this->as('GET', $messages . '/' . $id)['message'] ?? null;
        self::assertSame($gone, $receipt['changeAudience'] ?? null);
        self::assertSame(1, $receipt['people'] ?? null);
        self::assertSame(['email', 'sms'], $receipt['channels'] ?? null);
        self::assertTrue($receipt['noRecipientsLeft'] ?? false);
        $title = $receipt['changePreview']['title'] ?? null;
        self::assertSame('Your new link: Amara’s wedding', $title);
        self::assertSame(self::to($this->emails(), 'ada@example.test')->subject, $title);
    }

    #[Test]
    public function aCallOffKeepsItsQuietHoursExemptionWhenToldWithAnUntoldField(): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);
        $this->invited('Bisi', 'bisi@example.test', '+447700900456');
        $this->act('end');

        self::assertSame([['kind' => 'venueAdded', 'guests' => 1], ['kind' => 'calledOff', 'guests' => 2]], $this->untold()['items']);
        $check = $this->check();
        self::assertSame(2, $check['toldByTexts'] ?? null);
        self::assertSame(0, $check['textsWaiting'] ?? null);

        $this->tell(null);
        $this->work();

        $emails = $this->emails();
        self::assertCount(2, $emails);
        $adaEmail = self::to($emails, 'ada@example.test');
        self::assertSame('Changed: Amara’s wedding', $adaEmail->subject);
        self::assertStringContainsString("New venue\nThe venue is now Eko Hall.", $adaEmail->body);
        self::assertStringContainsString('has been called off', $adaEmail->body);
        $bisiEmail = self::to($emails, 'bisi@example.test');
        self::assertSame('Called off: Amara’s wedding', $bisiEmail->subject);
        self::assertStringNotContainsString('Eko Hall', $bisiEmail->body);
        self::assertStringStartsWith("Funmi Adeyemi: Changed: Amara's wedding\nYour page: ", $this->textTo('+447700900123'));
        self::assertStringContainsString('has been called off', $this->textTo('+447700900456'));
    }

    #[Test]
    public function onlyTheChannelsAcceptedInTheOriginalSendAppearInTheReceipt(): void
    {
        $this->invited('Ada', 'ada@example.test');
        $this->invited('Bayo', 'bayo@example.test');
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $id = Type\string()->coerce($this->tell(null)['id'] ?? null);

        $this->assertReceiptChannels($id, ['email']);

        self::service(Connection::class)->executeStatement('DELETE FROM notification_deliveries WHERE source_id = :id', ['id' => $id]);
        $this->assertReceiptChannels($id, []);
    }

    #[Test]
    public function aChangeAcceptedOnlyBySmsListsSmsWhileItWaitsForCredits(): void
    {
        $guest = $this->invited('Ada', 'ada@example.test', '+447700900123');
        (self::em()->find(Guest::class, $guest) ?? self::fail('No guest'))->setEmail(null);
        self::em()->flush();
        self::em()->clear();
        $this->setCredits(0);
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        self::assertSame(1, $this->check()['textsHeld'] ?? null);
        $id = Type\string()->coerce($this->tell(null)['id'] ?? null);
        $this->assertReceiptChannels($id, ['sms']);
    }

    #[Test]
    public function trySmsInsteadAfterABounceQuotesAndSendsTheOriginalChange(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test');
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $id = Type\string()->coerce($this->tell(null)['id'] ?? null);
        $this->assertReceiptChannels($id, ['email']);
        $this->work();
        self::assertSame([], $this->untold()['items']);
        $delivery = $this->emails()[0]['delivery'] ?? self::fail('No email delivery');
        self::service(MailWebhook::class)->receive([
            'RecordType' => 'Bounce',
            'Type' => 'HardBounce',
            'Email' => 'ada@example.test',
            'Metadata' => ['delivery' => $delivery],
        ]);
        (self::em()->find(Guest::class, $ada) ?? self::fail('No guest'))->setMobile('+447700900123');
        self::em()->flush();

        $path = '/api/events/' . $this->eventId . '/messages/' . $id . '/try-sms/' . $ada;
        $before = $this->creditBalance();
        $check = $this->as('POST', $path . '/check');
        self::assertSame(200, $this->statusCode(), Json\encode($check));
        self::assertSame(1, $check['toldByTexts'] ?? null);
        $this->as('POST', $path, ['rates' => $check['rates'] ?? null]);
        self::assertSame(202, $this->statusCode());
        $this->work();

        $this->assertReceiptChannels($id, ['email']);
        $text = $this->textTo('+447700900123');
        $sms = Type\shape(['parts' => Type\int()], true)->coerce($check['sms'] ?? null);
        $credits = Type\shape(['used' => Type\int()], true)->coerce($check['credits'] ?? null);
        self::assertStringContainsString('The start time is now 17:30 (was 16:00).', $text);
        self::assertSame(SmsSegmentCounter::count($text)->parts, $sms['parts']);
        self::assertSame($before - $this->creditBalance(), $credits['used']);
    }

    #[Test]
    public function retryingAConfirmedSendLeavesALaterChangeUntold(): void
    {
        $this->invited('Ada', 'ada@example.test');
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $this->tell(null, 'first-change');
        self::assertSame(202, $this->statusCode());
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);

        self::assertSame(['allTold' => true], $this->tell(null, 'first-change'));
        self::assertSame(200, $this->statusCode());
        self::assertSame([['kind' => 'venueAdded', 'guests' => 1]], $this->untold()['items']);
        $this->work();
        self::assertCount(1, $this->emails());

        $this->tell(null, 'later-change');
        self::assertSame(202, $this->statusCode());
        $this->work();
        $emails = $this->emails();
        self::assertCount(2, $emails);
        self::assertStringContainsString('The venue is now Eko Hall.', self::to(Vec\drop($emails, 1), 'ada@example.test')->body);
    }

    #[Test]
    public function aChangeUsesWhatsAppWithConsentEvenWhenTheNumberStoppedTexts(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->agreeToWhatsApp($ada);
        (self::em()->find(Guest::class, $ada) ?? self::fail('no guest'))->setEmail(null);
        self::em()->flush();
        self::em()->clear();
        self::service(GuestSuppressions::class)
            ->suppress(
                $this->organisation->getId(),
                GuestChannel::Texts,
                '+447700900123',
                GuestSuppressionReason::OptedOut,
            );
        $this->edit(['startsAt' => '2026-12-12T17:30', 'venue' => ['name' => 'Eko   Hall', 'address' => null]]);

        $check = $this->check();
        self::assertSame([0, 1, []], [$check['toldByTexts'], $check['toldByWhatsApp'], $check['cantBeTold']]);

        $sent = $this->tell('Bring an umbrella.');
        $this->work();

        self::assertSame(1, $sent['queued']['whatsapp'] ?? null);
        self::assertSame([], $this->textsTo('+447700900123'));
        self::assertSame([], $this->emails());
        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(1, $templates);
        $message = $templates[0]['message'];
        self::assertSame(['soirely_change_notice', 'en', WhatsAppCategory::Utility], [
            $message->name,
            $message->language,
            $message->category,
        ]);
        self::assertSame(
            ['Funmi Adeyemi', 'Amara’s wedding', 'The start time is now 17:30 (was 16:00). The venue is now Eko Hall.'],
            $message->body,
        );
    }

    #[Test]
    public function aChangeFallsBackToSmsWithoutConsentAfterStopAndWithMarketingApproval(): void
    {
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $bayo = $this->invited('Bayo', 'bayo@example.test', '+447700900456');
        $chi = $this->invited('Chi', 'chi@example.test', '+447700900789');
        $this->agreeToWhatsApp($bayo);
        $this->agreeToWhatsApp($chi, 'fr');
        self::service(GuestSuppressions::class)
            ->suppress(
                $this->organisation->getId(),
                GuestChannel::WhatsApp,
                '+447700900456',
                GuestSuppressionReason::OptedOut,
            );
        $whatsApp = self::service(RecordingWhatsAppSender::class);
        $whatsApp->approved = ['soirely_change_notice' => [
            'en' => WhatsAppCategory::Utility,
            'fr' => WhatsAppCategory::Marketing,
        ]];
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        $check = $this->check();
        self::assertSame([3, 0], [$check['toldByTexts'], $check['toldByWhatsApp']]);
        $this->tell(null);
        $this->work();

        self::assertCount(1, $this->textsTo('+447700900123'));
        self::assertCount(1, $this->textsTo('+447700900456'));
        self::assertCount(1, $this->textsTo('+447700900789'));
        self::assertSame([], $whatsApp->templates);
    }

    #[Test]
    #[DataProvider('unusableApprovals')]
    public function aWaitingChangeMovesToSmsAtItsOwnCostExceptForANumberThatStoppedTexts(?WhatsAppCategory $category): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $number = '+447700900123';
        $stoppedNumber = '+447700900456';
        $ada = $this->invited('Ada', 'ada@example.test', $number);
        $bayo = $this->invited('Bayo', 'bayo@example.test', $stoppedNumber);
        $this->agreeToWhatsApp($ada);
        $this->agreeToWhatsApp($bayo);
        (self::em()->find(Guest::class, $bayo) ?? self::fail('no guest'))->setEmail(null);
        self::em()->flush();
        self::em()->clear();
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        $sent = $this->tell(null);
        self::assertSame([0, 2], [$sent['queued']['sms'], $sent['queued']['whatsapp']]);
        $id = Type\string()->coerce($sent['id']);
        $this->work();
        self::assertSame([], $this->textsTo($number));

        $whatsApp = self::service(RecordingWhatsAppSender::class);
        $whatsApp->approved = ['soirely_change_notice' => null === $category
            ? ['fr' => WhatsAppCategory::Utility]
            : ['en' => $category]];
        self::service(GuestSuppressions::class)->suppress($this->organisation->getId(), GuestChannel::Texts, $stoppedNumber, GuestSuppressionReason::OptedOut);
        $this->setCredits(0);
        self::mockTime(new DateTimeImmutable('2026-11-22T09:00:00+00:00'));
        $this->work();

        $path = '/api/events/' . $this->eventId . '/messages';
        $details = Type\dict(Type\string(), Type\mixed())->coerce($this->as('GET', $path . '/' . $id)['message'] ?? null);
        $rows = Type\vec(Type\shape(['name' => Type\string(), 'channel' => Type\string(), 'state' => Type\string(), 'reason' => Type\nullable(Type\string()), 'held' => Type\nullable(Type\string())], true))->coerce($details['deliveries']);
        self::assertSame(
            [['Ada', 'sms', 'queued', null, 'credits'], ['Bayo', 'whatsapp', 'not_sent', 'failed', null]],
            Vec\map(Vec\filter($rows, static fn (array $row): bool => 'email' !== $row['channel']), static fn (array $row): array => [$row['name'], $row['channel'], $row['state'], $row['reason'], $row['held']]),
        );
        self::assertSame([], $whatsApp->templates);
        self::assertSame([], $this->textsTo($number));
        self::assertSame(0, $this->creditBalance());

        $this->setCredits(100);
        self::mockTime(new DateTimeImmutable('2026-11-22T09:01:00+00:00'));
        $this->work();
        $this->work();

        $text = $this->textTo($number);
        self::assertCount(1, $this->textsTo($number));
        self::assertSame([], $this->textsTo($stoppedNumber));
        self::assertSame([], $whatsApp->templates);
        self::assertStringContainsString('The start time is now 17:30 (was 16:00).', $text);
        self::assertMatchesRegularExpression('~\nYour page: https://app\.soirely\.test/i/\S+\nReply STOP to opt out\.\z~', $text);
        $use = SmsMeteredUse::of($number, SmsSegmentCounter::count($text)->parts);
        self::assertNotNull($use);
        $price = self::service(UsageMeter::class)->forecast($this->organisation->getId(), [$use]);
        self::assertGreaterThan(0, $price->credits);
        self::assertSame($price->credits, 100 - $this->creditBalance());

        $email = Iter\first($this->emails());
        self::assertNotNull($email);
        self::service(MailWebhook::class)->receive([
            'RecordType' => 'Delivery',
            'Recipient' => 'ada@example.test',
            'Metadata' => ['delivery' => $email['delivery']],
        ]);
        $rows = Type\vec(Type\shape(['deliveries' => Type\int(), 'reached' => Type\int()], true))->coerce($this->as('GET', $path)['messages'] ?? null);
        self::assertCount(1, $rows);
        self::assertSame(1, $rows[0]['deliveries'] - $rows[0]['reached']);
    }

    #[Test]
    public function aWaitingChangeStaysOnWhatsAppWhileApprovalIsUnavailable(): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $number = '+447700900123';
        $this->agreeToWhatsApp($this->invited('Ada', 'ada@example.test', $number));
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $sent = $this->tell(null);
        self::assertSame([0, 1], [$sent['queued']['sms'], $sent['queued']['whatsapp']]);
        $this->work();
        $balance = $this->creditBalance();

        $whatsApp = self::service(RecordingWhatsAppSender::class);
        $whatsApp->unavailableApprovals = ['soirely_change_notice'];
        self::mockTime(new DateTimeImmutable('2026-11-22T09:00:00+00:00'));
        $this->work();

        self::assertSame(
            ['channel' => 'whatsapp', 'status' => 'pending'],
            self::service(Connection::class)->fetchAssociative(
                "SELECT channel, status FROM notification_deliveries WHERE source_id = :id AND channel <> 'email'",
                ['id' => $sent['id']],
            ),
        );
        self::assertSame(0, Iter\count($whatsApp->templates));
        self::assertSame([], $this->textsTo($number));
        self::assertSame($balance, $this->creditBalance());

        $whatsApp->unavailableApprovals = [];
        $this->work();
        self::assertSame(0, Iter\count($whatsApp->templates));

        self::mockTime(new DateTimeImmutable('2026-11-22T09:01:00+00:00'));
        $this->work();
        self::assertCount(1, $whatsApp->templates);
        self::assertSame($number, $whatsApp->templates[0]['to']);
        self::assertSame([], $this->textsTo($number));
    }

    /** @return iterable<string, array{?WhatsAppCategory}> */
    public static function unusableApprovals(): iterable
    {
        yield 'approved as marketing' => [WhatsAppCategory::Marketing];
        yield 'language missing from approvals' => [null];
    }

    #[Test]
    #[DataProvider('fallbackDeadlines')]
    public function theFallbackSmsStillExpiresFromTheHostsOriginalSend(string $sendAt, string $reclassifyAt, string $expiresAt): void
    {
        self::mockTime(new DateTimeImmutable($sendAt));
        $number = '+447700900123';
        $this->agreeToWhatsApp($this->invited('Ada', 'ada@example.test', $number));
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $this->setCredits(0);
        $sent = $this->tell(null);
        self::assertSame(1, $sent['held']['whatsapp']);
        $id = Type\string()->coerce($sent['id']);
        $this->assertReceiptChannels($id, ['email', 'whatsapp']);
        $this->work();

        $whatsApp = self::service(RecordingWhatsAppSender::class);
        $whatsApp->approved = ['soirely_change_notice' => ['en' => WhatsAppCategory::Marketing]];
        self::mockTime(new DateTimeImmutable($reclassifyAt));
        $this->work();
        $this->setCredits(100);
        self::mockTime(new DateTimeImmutable($expiresAt));
        $this->work();

        self::assertSame([], $whatsApp->templates);
        self::assertSame([], $this->textsTo($number));
        self::assertSame(100, $this->creditBalance());
        $this->assertReceiptChannels($id, ['email', 'sms']);
        self::assertSame(
            ['channel' => 'sms', 'status' => 'too_late', 'not_sent_reason' => 'waited_for_credits'],
            self::service(Connection::class)->fetchAssociative(
                "SELECT channel, status, not_sent_reason FROM notification_deliveries WHERE source_id = :id AND channel <> 'email'",
                ['id' => $sent['id']],
            ),
        );
    }

    /** @return iterable<string, array{string, string, string}> */
    public static function fallbackDeadlines(): iterable
    {
        yield '48 hours after Send' => ['2026-11-21T13:20:00+00:00', '2026-11-22T13:20:00+00:00', '2026-11-23T13:20:00+00:00'];
        yield 'event starts first' => ['2026-12-12T15:20:00+00:00', '2026-12-12T16:00:00+00:00', '2026-12-12T17:30:00+00:00'];
    }

    #[Test]
    public function aChangeQuotesOneWhatsAppPerNumberAtEachCountrysUtilityRate(): void
    {
        $this->agreeToWhatsApp($this->invited('Ada', 'ada@example.test', '+447700900123'));
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $british = $this->usedCredits($this->check());

        $this->invited('Bisi', 'bisi@example.test', '+447700900123');
        $this->agreeToWhatsApp($this->invited('Chi', 'chi@example.test', '+2348035550142'));
        $this->edit(['startsAt' => '2026-12-12T18:00']);
        $check = $this->check();

        self::assertSame([3, 0, 2], [$check['toldByEmail'], $check['toldByTexts'], $check['toldByWhatsApp']]);
        self::assertSame($british + 2, $this->usedCredits($check));
        $this->tell(null);
        $this->work();
        self::assertCount(2, self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame([], $this->textsTo('+447700900123'));
    }

    #[Test]
    public function aChangeListsItsWhatsAppReceiptsAndChargesWhatMetaBilled(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test', '+2348035550142');
        $bisi = $this->invited('Bisi', 'bisi@example.test', '+447700900456');
        $this->invited('Chi', 'chi@example.test', '+447700900789');
        $this->agreeToWhatsApp($ada);
        $this->agreeToWhatsApp($bisi);
        (self::em()->find(Guest::class, $bisi) ?? self::fail('no guest'))->setEmail(null);
        self::em()->flush();
        self::em()->clear();
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        $id = Type\string()->coerce($this->tell(null)['id'] ?? null);
        $this->work();
        $before = $this->creditBalance();
        $templates = Dict\from_entries(Vec\map(
            self::service(RecordingWhatsAppSender::class)->templates,
            static fn (array $sent): array => [$sent['to'], $sent['id']],
        ));
        self::assertCount(2, $templates);
        $path = '/api/events/' . $this->eventId . '/messages';
        $receiptStates = function () use ($path, $id): array {
            $details = Type\dict(Type\string(), Type\mixed())->coerce($this->as('GET', $path . '/' . $id)['message'] ?? null);
            self::assertSame(['email', 'sms', 'whatsapp'], $details['channels']);
            $rows = Type\vec(Type\shape(['channel' => Type\string(), 'name' => Type\string(), 'state' => Type\string()], true))->coerce($details['deliveries']);

            return Dict\from_entries(Vec\map(
                Vec\filter($rows, static fn (array $row): bool => 'whatsapp' === $row['channel']),
                static fn (array $row): array => [$row['name'], $row['state']],
            ));
        };

        self::assertSame(['Ada' => 'sent', 'Bisi' => 'sent'], $receiptStates());
        $webhook = self::service(WhatsAppStatusWebhook::class);
        $webhook->receive($templates['+2348035550142'], 'delivered', 'marketing', null);
        $webhook->receive($templates['+447700900456'], 'failed', null, '131026');
        self::assertSame(['Ada' => 'delivered', 'Bisi' => 'bounced'], $receiptStates());
        $webhook->receive($templates['+2348035550142'], 'read', 'marketing', null);
        self::assertSame(['Ada' => 'read', 'Bisi' => 'bounced'], $receiptStates());

        foreach ($this->emails() as $email) {
            if ('chi@example.test' === $email['recipient']->emailAddress) {
                self::service(MailWebhook::class)->receive([
                    'RecordType' => 'Delivery',
                    'Recipient' => 'chi@example.test',
                    'Metadata' => ['delivery' => $email['delivery']],
                ]);
            }
        }
        $list = Type\vec(Type\dict(Type\string(), Type\mixed()))->coerce($this->as('GET', $path)['messages'] ?? null);
        self::assertCount(1, $list);
        self::assertSame(['email', 'sms', 'whatsapp'], $list[0]['channels']);
        self::assertSame([2, 3], [$list[0]['reached'], $list[0]['deliveries']]);
        self::assertSame(2, $before - $this->creditBalance());
        self::assertSame(['marketing'], self::service(Connection::class)->fetchFirstColumn(
            "SELECT whats_app_category FROM usage_records WHERE kind = 'whatsapp' AND organisation_id = :organisation",
            ['organisation' => $this->organisation->getId()->toRfc4122()],
        ));
    }

    #[Test]
    public function aNewLinkGoesAtTheWhatsAppButtonsNewToken(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->agreeToWhatsApp($ada);
        $old = (self::em()->find(Guest::class, $ada) ?? self::fail('no guest'))->getLinkToken();
        $this->as('POST', '/api/events/' . $this->eventId . '/guests/' . $ada . '/link/replace');
        self::assertSame(204, $this->statusCode());
        self::em()->clear();
        $new = (self::em()->find(Guest::class, $ada) ?? self::fail('no guest'))->getLinkToken();
        self::assertNotSame($old, $new);

        $this->tell(null);
        $this->work();

        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(1, $templates);
        $message = $templates[0]['message'];
        self::assertSame($new, $message->button);
        self::assertSame('Your hosts have sent you a new link for Amara’s wedding. Your old link no longer works.', $message->body[2]);
        self::assertSame([], $this->textsTo('+447700900123'));
    }

    #[Test]
    public function anOverlongWhatsAppParameterFallsBackToTheWholeText(): void
    {
        $old = Str\repeat("q\u{0301}\u{0302}\u{0303}", 150);
        $new = Str\repeat("z\u{0300}\u{0302}\u{0303}", 150);
        $this->edit(['venue' => ['name' => null, 'address' => $old]]);
        $this->agreeToWhatsApp($this->invited('Ada', 'ada@example.test', '+447700900123'));
        $this->edit(['venue' => ['name' => null, 'address' => $new]]);

        $check = $this->check();
        self::assertSame([1, 0], [$check['toldByTexts'], $check['toldByWhatsApp']]);
        $this->tell(null);
        $this->work();

        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertStringContainsString($new . ' (was ' . $old . ')', $this->textTo('+447700900123'));
    }

    #[Test]
    public function aWhatsAppChangeHeldAtNightCountsOnceAndExpiresWithoutCredits(): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $this->agreeToWhatsApp($this->invited('Ada', 'ada@example.test', '+447700900123'));
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $this->setCredits(0);

        $check = $this->check();
        self::assertSame([1, 1, 1, 0], [
            $check['whatsAppHeld'],
            $check['whatsAppWaiting'],
            $check['peopleWaiting'],
            $check['textsWaiting'],
        ]);
        $sent = $this->tell(null);
        self::assertSame(['sms' => 0, 'whatsapp' => 1, 'guests' => 1], $sent['held']);
        $this->work();
        self::assertCount(1, $this->emails());

        self::mockTime(new DateTimeImmutable('2026-11-24T09:00:00+00:00'));
        $this->work();
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates);
        self::assertSame('too_late', self::service(Connection::class)
            ->fetchOne(
                "SELECT status FROM notification_deliveries WHERE source_id = :id AND channel = 'whatsapp'",
                ['id' => $sent['id']],
            ));
    }

    #[Test]
    public function aPauseAndResumeUseEachGuestsLanguageAndCanSendWhileTheEventIsPaused(): void
    {
        $languages = [
            '+447700900123' => 'en',
            '+447700900124' => 'es',
            '+447700900125' => 'fr',
            '+447700900126' => 'pt',
        ];
        foreach ($languages as $number => $language) {
            $this->agreeToWhatsApp($this->invited($language, $language . '@example.test', $number), $language);
        }
        $sender = self::service(RecordingWhatsAppSender::class);
        $translator = self::service(TranslatorInterface::class);
        foreach (['pause' => 'paused', 'resume' => 'resumed'] as $action => $line) {
            $this->act($action);
            $start = Iter\count($sender->templates);
            $this->tell(null);
            $this->work();

            $sent = Vec\drop($sender->templates, $start);
            self::assertCount(4, $sent);
            foreach ($sent as $delivery) {
                $language = $languages[$delivery['to']];
                self::assertSame($language, $delivery['message']->language);
                self::assertSame(
                    $translator->trans('change_notice.line.' . $line, ['event' => 'Amara’s wedding'], 'messages', $language),
                    $delivery['message']->body[2],
                );
            }
        }
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
    }

    #[Test]
    public function aLateChangeAndEndNowSkipQuietHoursOnWhatsApp(): void
    {
        $this->edit(['endsAt' => '2026-12-14T00:00']);
        $this->agreeToWhatsApp($this->invited('Ada', 'ada@example.test', '+447700900123'));
        self::mockTime(new DateTimeImmutable('2026-12-11T23:30:00+00:00'));
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        self::assertSame(0, $this->check()['whatsAppWaiting']);
        $this->tell(null);
        $this->work();

        self::mockTime(new DateTimeImmutable('2026-12-12T21:00:00+00:00'));
        $this->act('end');
        self::assertSame(0, $this->check()['whatsAppWaiting']);
        $this->tell(null);
        $this->deleteEvent();
        $this->work();

        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(2, $templates);
        self::assertSame('The start time is now 17:30 (was 16:00).', $templates[0]['message']->body[2]);
        self::assertStringContainsString('has ended early.', $templates[1]['message']->body[2]);
    }

    #[Test]
    public function aWhatsAppCallOffGoesAtNightAfterDeletion(): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $this->agreeToWhatsApp($this->invited('Ada', 'ada@example.test', '+447700900123'));
        $this->act('end');

        $check = $this->check();
        self::assertSame([1, 0], [$check['toldByWhatsApp'], $check['whatsAppWaiting']]);
        $this->tell(null);
        $this->deleteEvent();
        $this->work();

        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(1, $templates);
        self::assertStringContainsString('has been called off', $templates[0]['message']->body[2]);
        self::assertSame([], $this->textsTo('+447700900123'));
    }

    #[Test]
    public function atNightAStartTimeChangeWaitsForTheMorningAndACallOffIsTextedAtOnce(): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        self::assertSame(1, $this->check()['textsWaiting'] ?? null);
        $id = Type\string()->coerce($this->tell(null)['id'] ?? null);
        $this->assertReceiptChannels($id, ['email', 'sms']);
        $this->work();
        self::assertSame([], $this->textsTo('+447700900123'), 'a field change three weeks out waits for 09:00');

        $this->act('end');
        $check = $this->check();
        self::assertSame(0, $check['textsWaiting'] ?? null);
        $line = 'Amara’s wedding has been called off. It won’t go ahead.';
        self::assertSame($line, $check['items'][0]['line'] ?? null);
        $id = Type\string()->coerce($this->tell(null)['id'] ?? null);
        $receipt = $this->as('GET', '/api/events/' . $this->eventId . '/messages/' . $id);
        self::assertSame('Called off: Amara’s wedding', $receipt['message']['changePreview']['title'] ?? null);
        self::assertSame($line, $receipt['message']['changePreview']['items'][0]['line'] ?? null);
        $this->work();
        self::assertStringContainsString("Amara's wedding has been called off. It won't go ahead.", $this->textTo('+447700900123'));
    }

    #[Test]
    public function aCallOffToldBeforeTheEventIsDeletedStillGoesAndAStartTimeChangeDoesNot(): void
    {
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $this->tell(null);
        $this->deleteEvent();
        $this->work();

        self::assertSame([], $this->emails(), 'nothing else goes for a deleted event');
        self::assertSame([], $this->textsTo('+447700900123'));

        self::service(Connection::class)->executeStatement('UPDATE events SET deleted_at = NULL WHERE id = :id', ['id' => $this->eventId]);
        $this->act('end');
        $this->tell(null);
        $this->deleteEvent();
        $this->work();

        $email = self::to($this->emails(), 'ada@example.test');
        self::assertSame('Called off: Amara’s wedding', $email->subject);
        self::assertStringContainsString("Amara’s wedding has been called off. It won't go ahead.", $email->body);
        $text = $this->textTo('+447700900123');
        self::assertStringContainsString("Amara's wedding has been called off. It won't go ahead.", $text);
        self::assertMatchesRegularExpression('~\nYour page: https://app\.soirely\.test/i/\S+\nReply STOP to opt out\.\z~', $text);
    }

    #[Test]
    public function aCallOffTheBalanceCoversInPartTextsWhomItCoversAndTheRestOnceCreditsArriveEvenAtNight(): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->invited('Bayo', 'bayo@example.test', '+447700900456');
        $this->act('end');
        $both = Type\shape(['used' => Type\int()], true)->coerce($this->check()['credits'] ?? null)['used'];
        $this->setCredits(Math\div($both, 2));

        $check = $this->check();
        self::assertSame([1, 0], [$check['textsHeld'] ?? null, $check['textsWaiting'] ?? null], Json\encode($check));
        $this->tell(null);
        $this->work();

        self::assertCount(2, $this->emails(), 'every email goes');
        self::assertCount(1, [...$this->textsTo('+447700900123'), ...$this->textsTo('+447700900456')], 'the balance covers one text, and the other waits rather than going below 0');

        $this->setCredits(100000);
        self::mockTime(new DateTimeImmutable('2026-11-21T23:31:00+00:00'));
        $this->work();

        self::assertStringContainsString("Amara's wedding has been called off. It won't go ahead.", $this->textTo('+447700900123'));
        self::assertStringContainsString("Amara's wedding has been called off. It won't go ahead.", $this->textTo('+447700900456'));
    }

    #[Test]
    public function aChangeInside24HoursOfTheStartIsTextedAtNight(): void
    {
        self::mockTime(new DateTimeImmutable('2026-12-11T23:30:00+00:00'));
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        self::assertSame(0, $this->check()['textsWaiting'] ?? null);
        $this->tell(null);
        $this->work();
        self::assertStringContainsString('The start time is now 17:30 (was 16:00).', $this->textTo('+447700900123'));
    }

    #[Test]
    public function aFieldSetBackToWhatGuestsWereToldLeavesTheBannerAndAPauseUndoneByItsResumeAddsNoBackOn(): void
    {
        $this->invited('Ada', 'ada@example.test');
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $this->edit(['startsAt' => '2026-12-12T16:00']);
        $this->act('pause');
        $this->act('resume');

        self::assertSame(['items' => [], 'guests' => 0], $this->untold());
        self::assertSame(['allTold' => true], $this->check());
    }

    #[Test]
    public function theSameNoticePostedTwiceTellsEachGuestOnce(): void
    {
        $this->invited('Ada', 'ada@example.test');
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        $this->tell(null, 'one-key');
        $again = $this->tell(null, 'another-key');
        $this->work();

        self::assertSame(['allTold' => true], $again);
        self::assertCount(1, $this->emails());
    }

    #[Test]
    public function aLaterChangeTellsOnlyWhatGuestsWereNotToldWithTheOldValueTheyWereLastTold(): void
    {
        $this->invited('Ada', 'ada@example.test');
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $this->tell(null);
        $this->edit(['startsAt' => '2026-12-12T18:00']);
        $this->tell(null);
        $this->work();

        $bodies = Vec\map($this->emails(), static fn (array $one): string => $one['notification']->body);
        self::assertStringContainsString('The start time is now 18:00 (was 17:30).', $bodies[1] ?? '');
    }

    #[Test]
    public function aCallOffGoesToEveryoneInvitedAndAPauseLeavesOutThoseNotComing(): void
    {
        $this->invited('Ada', 'ada@example.test');
        $bisi = $this->invited('Bisi', 'bisi@example.test');
        self::em()->find(Guest::class, $bisi)?->reply(GuestReply::NotComing, new DateTimeImmutable(), GuestReplySource::Host);
        self::em()->flush();
        self::em()->clear();

        $this->act('pause');
        self::assertSame([['kind' => 'paused', 'guests' => 1]], $this->untold()['items']);

        $this->act('end');
        self::assertSame([['kind' => 'calledOff', 'guests' => 2]], $this->untold()['items']);
    }

    #[Test]
    public function endingBeforeTheLastDayOffersToTellInvitedGuestsWhoHaveNotDeclined(): void
    {
        $this->edit(['endsAt' => '2026-12-14T00:00']);
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $bisi = $this->invited('Bisi', 'bisi@example.test');
        self::em()->find(Guest::class, $bisi)?->reply(GuestReply::NotComing, new DateTimeImmutable(), GuestReplySource::Host);
        self::em()->flush();
        self::em()->clear();
        self::mockTime(new DateTimeImmutable('2026-12-12T21:00:00+00:00'));

        $this->act('end');

        self::assertSame([['kind' => 'endedEarly', 'guests' => 1]], $this->untold()['items']);
        $this->work();
        self::assertSame([], $this->emails());

        $previewLine = 'Amara’s wedding has ended early. What was still to come won’t go ahead.';
        self::assertSame($previewLine, $this->check()['items'][0]['line'] ?? null);
        $id = Type\string()->coerce($this->tell(null)['id'] ?? null);
        self::assertSame(202, $this->statusCode());
        $receipt = $this->as('GET', '/api/events/' . $this->eventId . '/messages/' . $id);
        self::assertSame('Ended early: Amara’s wedding', $receipt['message']['changePreview']['title'] ?? null);
        self::assertSame($previewLine, $receipt['message']['changePreview']['items'][0]['line'] ?? null);
        $this->deleteEvent();
        $this->work();

        $line = "has ended early. What was still to come won't go ahead.";
        self::assertStringContainsString($line, self::to($this->emails(), 'ada@example.test')->body);
        self::assertStringContainsString($line, $this->textTo('+447700900123'));
        self::assertMatchesRegularExpression('~\nYour page: https://app\.soirely\.test/i/\S+\nReply STOP to opt out\.\z~', $this->textTo('+447700900123'));
        self::assertCount(1, $this->emails());
    }

    #[Test]
    public function endingOnTheLastDayOfAMultiDayEventAddsNoNoticeEvenWhenItEndsAtMidnight(): void
    {
        $this->edit(['endsAt' => '2026-12-14T00:00']);
        $this->invited('Ada', 'ada@example.test');
        self::mockTime(new DateTimeImmutable('2026-12-13T21:00:00+00:00'));

        $this->act('end');

        self::assertSame([], $this->untold()['items']);
    }

    #[Test]
    public function endingAOneDayEventLeavesUnrelatedChangesOnTheBanner(): void
    {
        $this->invited('Ada', 'ada@example.test');
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);
        self::mockTime(new DateTimeImmutable('2026-12-12T21:00:00+00:00'));

        $this->act('end');

        self::assertSame([['kind' => 'venueAdded', 'guests' => 1]], $this->untold()['items']);
    }

    #[Test]
    public function dismissSendsNothingAndOnlyALaterChangeBringsTheBannerBack(): void
    {
        $this->invited('Ada', 'ada@example.test');
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        $this->as('POST', '/api/events/' . $this->eventId . '/notices/dismiss');
        self::assertSame(204, $this->statusCode());
        self::assertSame([], $this->untold()['items']);

        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);
        self::assertSame([['kind' => 'venueAdded', 'guests' => 1]], $this->untold()['items']);
        $this->work();
        self::assertSame([], $this->emails());

        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();
        $first = self::to($this->emails(), 'ada@example.test')->body;
        self::assertStringContainsString('The venue is now Eko Hall.', $first);
        self::assertStringNotContainsString('17:30', $first);

        $this->edit(['startsAt' => '2026-12-12T18:00']);
        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();
        self::assertCount(2, $this->emails());
        $second = self::to(Vec\drop($this->emails(), 1), 'ada@example.test')->body;
        self::assertStringContainsString('The start time is now 18:00 (was 16:00).', $second);
        self::assertStringNotContainsString('Eko Hall', $second);
    }

    #[Test]
    public function aChangeWithNoInvitedGuestOffersNothing(): void
    {
        $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => 'Not yet', 'email' => 'later@example.test']);
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        self::assertSame(['items' => [], 'guests' => 0], $this->untold());
    }

    #[Test]
    public function aNameKeptWithItsAddressTakenAwayIsNoLineAndAnAddressAddedIsItsOwn(): void
    {
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => '1 Marina, Lagos']]);
        $this->invited('Ada', 'ada@example.test');
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);

        self::assertSame([], $this->untold()['items']);

        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => '2 Broad Street, Lagos']]);

        self::assertSame([['kind' => 'venue', 'guests' => 1]], $this->untold()['items']);
    }

    #[Test]
    public function aSendWhileSoirelyHasStoppedTheOrganisationsMessagesIsRefusedAndTheChangeStaysUntold(): void
    {
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        self::service(Connection::class)->executeStatement('UPDATE organisations SET messages_stopped_at = :at WHERE id = :id', ['at' => '2026-11-21 09:00:00', 'id' => $this->organisation->getId()->toRfc4122()]);

        $refused = $this->tell('Bring an umbrella.');
        $this->work();

        self::assertSame(409, $this->statusCode(), Json\encode($refused));
        self::assertStringEndsWith('/messages_stopped', Type\string()->coerce($refused['type'] ?? null));
        self::assertSame([], $this->emails());
        self::assertSame([], self::service(RecordingTextMessageSender::class)->sent);
        self::assertSame([['kind' => 'startTime', 'guests' => 1]], $this->untold()['items'], 'nothing was told, so the banner stays');
    }

    #[Test]
    public function theVenueChangeUsesEachGuestsLanguageInEmailAndText(): void
    {
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);
        $guests = [
            ['es', '+447700900123', 'Nuevo lugar: Marina Hall (antes: Eko Hall).'],
            ['fr', '+447700900456', "Nouveau lieu\u{00A0}: Marina Hall (avant\u{00A0}: Eko Hall)."],
            ['pt', '+447700900789', 'Novo local: Marina Hall (antes: Eko Hall).'],
        ];

        foreach ($guests as [$locale, $mobile]) {
            $guest = $this->invited($locale, $locale . '@example.test', $mobile);
            (self::em()->find(Guest::class, $guest) ?? self::fail('no guest'))->choseLanguage($locale);
            self::em()->flush();
        }

        $this->edit(['venue' => ['name' => 'Marina Hall', 'address' => null]]);
        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();

        foreach ($guests as [$locale, $mobile, $line]) {
            self::assertStringContainsString($line, self::to($this->emails(), $locale . '@example.test')->body);
            self::assertStringContainsString(PlainPunctuation::of($line), $this->textTo($mobile));
        }
    }

    #[Test]
    public function aVenueIsNamedByItsAddressWhenItHasNoNameAndItsRemovalSaysToBeConfirmed(): void
    {
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['venue' => ['name' => null, 'address' => '1 Marina, Lagos']]);
        self::assertFalse($this->check()['emailAddsAddress'] ?? null);
        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();

        $added = self::to($this->emails(), 'ada@example.test')->body;
        self::assertStringContainsString('The venue is now 1 Marina, Lagos.', $added);
        self::assertStringNotContainsString('Open in maps', $added);

        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => '2 Broad Street, Lagos']]);
        self::assertTrue($this->check()['emailAddsAddress'] ?? null);
        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();

        $named = self::to(Vec\drop($this->emails(), 1), 'ada@example.test')->body;
        self::assertStringContainsString('The venue is now Eko Hall (was 1 Marina, Lagos).', $named);
        self::assertStringContainsString("\n2 Broad Street, Lagos\nOpen in maps", $named);
        self::assertStringNotContainsString('2 Broad Street', $this->textsTo('+447700900123')[1] ?? '');

        $this->edit(['venue' => null]);
        self::assertFalse($this->check()['emailAddsAddress'] ?? null);
        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();

        self::assertCount(3, $this->emails());
        $removed = self::to(Vec\drop($this->emails(), 2), 'ada@example.test')->body;
        self::assertStringContainsString('The venue is to be confirmed (was Eko Hall).', $removed);
        self::assertStringContainsString('The venue is to be confirmed (was Eko Hall).', $this->textsTo('+447700900123')[2] ?? '');
    }

    #[Test]
    public function theAddressHintRequiresEmailToAGuestAffectedByTheVenueChange(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => '2 Broad Street, Lagos']]);
        $this->invited('Bisi', 'bisi@example.test');
        $this->edit(['startsAt' => '2026-12-12T18:00']);

        $guest = self::em()->find(Guest::class, $ada) ?? self::fail('no guest');
        $guest->setEmail(null);
        self::em()->flush();

        $check = $this->check();
        self::assertSame(1, $check['toldByEmail'] ?? null);
        self::assertSame(1, $check['toldByTexts'] ?? null);
        self::assertFalse($check['emailAddsAddress'] ?? null);
    }

    #[Test]
    public function aMultiDayMoveUsesAPlainWeekdayFreeTextRangeAndAnEndOnTheSameDayAddsNothing(): void
    {
        $this->edit(['endsAt' => '2026-12-14T00:00']);
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['startsAt' => '2026-12-19T16:00', 'endsAt' => '2026-12-21T00:00']);

        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();
        self::assertStringContainsString('The dates are now Sat 19 – Sun 20 Dec (was Sat 12 – Sun 13 Dec).', self::to($this->emails(), 'ada@example.test')->body);
        self::assertStringContainsString('The dates are now 19 - 20 Dec (was 12 - 13 Dec).', $this->textTo('+447700900123'));

        $this->edit(['endsAt' => '2026-12-20T19:00']);
        self::assertSame(['allTold' => true], $this->check());

        $this->edit(['endsAt' => '2026-12-21T19:00']);
        self::assertSame([['kind' => 'date', 'guests' => 1]], $this->untold()['items']);
    }

    #[Test]
    public function aStartMoveThatCarriesTheEndPastMidnightTellsTheDateAndStartTogether(): void
    {
        $this->edit(['endsAt' => '2026-12-12T23:00']);
        $this->invited('Ada', 'ada@example.test', '+447700900123');

        $this->edit(['startsAt' => '2026-12-12T17:30', 'endsAt' => '2026-12-13T00:30']);

        $date = 'The dates are now Sat 12 – Sun 13 Dec (was Sat 12 Dec).';
        $start = 'The start time is now 17:30 (was 16:00).';
        $items = Type\vec(Type\shape(['kind' => Type\string(), 'line' => Type\string()], true))->coerce($this->check()['items'] ?? null);
        self::assertSame(['date' => $date, 'startTime' => $start], Dict\from_entries(Vec\map($items, static fn (array $item): array => [$item['kind'], $item['line']])));
        self::assertSame([], $this->emails());

        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();

        self::assertStringContainsString($date . "\n" . $start, self::to($this->emails(), 'ada@example.test')->body);
        self::assertStringContainsString("The dates are now 12 - 13 Dec (was 12 Dec).\n" . $start, $this->textTo('+447700900123'));
    }

    #[Test]
    #[DataProvider('textKinds')]
    public function localisedTextPrefixesPreserveGsm7AndAddOnlyTheFrenchSpace(string $kind): void
    {
        $id = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $guest = self::em()->find(Guest::class, $id) ?? self::fail('no guest');
        $was = ToldDetails::of($guest->getEvent());
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $guest = self::em()->find(Guest::class, $id) ?? self::fail('no guest');
        $event = $guest->getEvent();
        $lines = [new ChangeLine($kind, $was, ToldDetails::of($event))];
        $wording = self::service(ChangeNoticeWording::class);
        $sender = new SmsFrom('+447700900999', takesReplies: true);
        $translator = self::service(TranslatorInterface::class);
        $prefixArguments = ['hosts' => 'Funmi Adeyemi', 'notice' => 'Update'];
        $english = SmsSegmentCounter::count('Funmi Adeyemi: Update')->characters;

        foreach (['en' => 'Funmi Adeyemi: ', 'es' => 'Funmi Adeyemi: ', 'fr' => 'Funmi Adeyemi : ', 'pt' => 'Funmi Adeyemi: '] as $locale => $prefix) {
            $prefixedNotice = $translator->trans('change_notice.sms_prefix', $prefixArguments, locale: $locale);
            self::assertSame($english + ('fr' === $locale ? 1 : 0), SmsSegmentCounter::count($prefixedNotice)->characters, $locale);

            foreach ([true, false] as $first) {
                $text = $wording->text($event, $guest, $lines, $locale, $sender, $first, preview: false);
                self::assertStringStartsWith($prefix, $text, $locale);
                self::assertFalse(SmsSegmentCounter::count($text)->unicode, $locale);
            }
        }
    }

    /** @return iterable<string, array{string}> */
    public static function textKinds(): iterable
    {
        yield 'regular change' => [ChangeLine::START_TIME];
        yield 'replacement link' => [ChangeLine::LINK];
    }

    #[Test]
    public function aFrenchAugustDateUsesNumericDaysOnlyInText(): void
    {
        $guest = $this->invited('Ada', 'ada@example.test', '+447700900123');
        (self::em()->find(Guest::class, $guest) ?? self::fail('no guest'))->choseLanguage('fr');
        self::em()->flush();

        $this->edit(['startsAt' => '2027-07-30T16:00', 'endsAt' => '2027-08-03T00:00']);
        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();

        self::assertStringContainsString('30/07 - 02/08', $this->textTo('+447700900123'));
        self::assertStringContainsString('août', self::to($this->emails(), 'ada@example.test')->body);

        $this->edit(['startsAt' => '2027-08-13T16:00', 'endsAt' => '2027-08-13T23:00']);
        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();

        $text = $this->textsTo('+447700900123')[1] ?? '';
        self::assertStringContainsString('13/08', $text);
        self::assertStringContainsString('30/07 - 02/08', $text);
        self::assertFalse(SmsSegmentCounter::count($text)->unicode);
    }

    #[Test]
    public function optedOutAddressesAndNumbersAreExcludedFromTheNotice(): void
    {
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->invited('Bisi', 'bisi@example.test', '+447700900456');
        $suppressions = self::service(GuestSuppressions::class);
        $suppressions->suppress($this->organisation->getId(), GuestChannel::Email, 'ada@example.test', GuestSuppressionReason::Unsubscribed);
        $suppressions->stopTextsEverywhere('+447700900123');
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        $check = $this->check();
        self::assertSame([1, 1], [$check['toldByEmail'] ?? null, $check['toldByTexts'] ?? null]);
        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        $this->work();

        self::assertCount(1, $this->emails());
        self::assertStringContainsString('The start time is now 17:30 (was 16:00).', self::to($this->emails(), 'bisi@example.test')->body);
        self::assertSame([], $this->textsTo('+447700900123'));
        self::assertStringContainsString('The start time is now 17:30 (was 16:00).', $this->textTo('+447700900456'));
    }

    #[Test]
    public function aNoteIsKeptWithOnlyTheGuestsOwnChangesAndWhitespaceAloneKeepsNoNote(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);
        $bisi = $this->invited('Bisi', 'bisi@example.test');
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $uninvolved = $this->invited('Chi', 'chi@example.test');
        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));

        $sent = $this->tell(" \nBring an umbrella.\n  Use the side door.\n ");
        self::assertSame(202, $this->statusCode());
        $message = $this->message($sent);
        self::assertSame("Bring an umbrella.\n  Use the side door.", $message->getBody());
        self::assertSame(['startTime', 'venueAdded'], Vec\map(ChangeLine::toldBy($message, $ada), static fn (ChangeLine $line): string => $line->kind));
        self::assertSame(['startTime'], Vec\map(ChangeLine::toldBy($message, $bisi), static fn (ChangeLine $line): string => $line->kind));
        self::assertSame([], ChangeLine::toldBy($message, $uninvolved));
        $this->work();
        self::assertSame([], $this->textsTo('+447700900123'));

        $this->edit(['startsAt' => '2026-12-12T18:00']);
        $sent = $this->tell(" \n \t ");
        self::assertSame(202, $this->statusCode());
        self::assertSame('', $this->message($sent)->getBody());
    }

    #[Test]
    public function aChangeNoteShowsOnlyTheGuestsOwnPreparedLinesAndKeepsTheWholeNote(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['venue' => ['name' => 'Eko Hall', 'address' => null]]);
        $bisi = $this->invited('Bisi', 'bisi@example.test');
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $chi = $this->invited('Chi', 'chi@example.test');
        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $note = "Use the side door.\n" . Str\repeat('a', 9000);
        $sent = $this->tell($note);
        self::assertSame(202, $this->statusCode());

        $adaMessages = $this->pageMessages($this->pageToken($ada));
        self::assertCount(1, $adaMessages);
        [$merged] = $adaMessages;
        self::assertSame($sent['id'], $merged['id']);
        self::assertSame('change', $merged['kind']);
        self::assertSame($note, $merged['text']);
        self::assertSame(['The start time is now 17:30 (was 16:00).', 'The venue is now Eko Hall.'], $merged['lines']['en']);
        self::assertSame(['Début à 17:30 (au lieu de 16:00).'], $this->pageMessages($this->pageToken($bisi))[0]['lines']['fr']);
        self::assertSame([], $this->pageMessages($this->pageToken($chi)));

        // A legacy change can have a wider delivery audience than its recorded field changes.
        self::service(Connection::class)->executeStatement('UPDATE guest_messages SET went_to = ? WHERE id = ?', [Json\encode([$ada, $bisi, $chi]), $sent['id']]);
        self::em()->clear();
        self::assertSame([], $this->pageMessages($this->pageToken($chi)));

        $this->edit(['startsAt' => '2026-12-12T18:00']);
        $this->tell(null);
        self::assertSame(202, $this->statusCode());
        self::assertSame([$sent['id']], Vec\map($this->pageMessages($this->pageToken($ada)), static fn (array $entry): mixed => $entry['id']));
    }

    #[Test]
    public function aCallOffNoteAppearsOnTheCalledOffPage(): void
    {
        $guest = $this->invited('Ada', 'ada@example.test');
        $token = $this->pageToken($guest);
        $this->act('end');
        $sent = $this->tell('We will be in touch.');
        self::assertSame(202, $this->statusCode());

        $messages = $this->pageMessages($token);
        self::assertCount(1, $messages);
        self::assertSame($sent['id'], $messages[0]['id']);
        self::assertSame(['L’événement Amara’s wedding est annulé.'], $messages[0]['lines']['fr']);
        self::assertSame('We will be in touch.', $messages[0]['text']);
    }

    #[Test]
    public function aLongPreparedNoticeIsQuotedAndSentInFullWithoutChargingForTheNote(): void
    {
        $old = Str\repeat('Old Hall ', 22) . 'East';
        $new = Str\repeat('New Hall ', 22) . 'West';
        $this->edit(['venue' => ['name' => null, 'address' => $old]]);
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['startsAt' => '2026-12-13T17:30', 'endsAt' => '2026-12-13T23:00', 'venue' => ['name' => null, 'address' => $new]]);

        $before = $this->creditBalance();
        $check = $this->check();
        $quote = Type\shape(['used' => Type\int(), 'after' => Type\int()])->coerce($check['credits'] ?? null);
        $sent = $this->as('POST', '/api/events/' . $this->eventId . '/notices', ['confirm' => true, 'note' => Str\repeat('Note for the page. ', 40), 'rates' => $check['rates'] ?? null]);
        self::assertSame(202, $this->statusCode(), Json\encode($sent));
        $this->work();

        $text = $this->textTo('+447700900123');
        self::assertGreaterThan(3, SmsSegmentCounter::count($text)->parts);
        self::assertStringContainsString('The venue is now ' . $new . ' (was ' . $old . ').', $text);
        self::assertStringNotContainsString('Note for the page.', $text);
        $after = $this->creditBalance();
        self::assertSame(['used' => $before - $after, 'after' => $after], $quote);
    }

    #[Test]
    public function postNoticesRequiresMessagesManageAndRefusesEventsThatCanNoLongerSend(): void
    {
        $guest = $this->invited('Ada', 'ada@example.test');
        $guestPath = '/api/events/' . $this->eventId . '/guests/' . $guest;
        $this->as('POST', $guestPath . '/link/replace');
        self::assertSame(204, $this->statusCode());
        $this->edit(['startsAt' => '2026-12-12T17:30']);
        $viewer = self::service(UserRegistrar::class)->register('viewer@ire.events', 'Viewer', self::PASSWORD)->user;
        self::onboard($viewer, withOrganisation: false);
        $organisation = self::em()->find(Organisation::class, $this->organisation->getId()) ?? self::fail('no organisation');
        $role = self::em()->getRepository(Role::class)->findOneBy(['organisation' => $organisation, 'seededAs' => SeededRole::Member]) ?? self::fail('no member role');
        self::em()->persist(new Membership($organisation, $viewer, $role, MembershipStatus::Active, new DateTimeImmutable()));
        self::em()->flush();
        self::onEvent($viewer, $this->eventId, EventRole::CanView);
        $path = '/api/events/' . $this->eventId . '/notices';

        $details = $this->as('GET', $guestPath, actor: $viewer);
        self::assertSame(200, $this->statusCode());
        self::assertArrayNotHasKey('linkReplacement', Type\dict(Type\string(), Type\mixed())->coerce($details['guest'] ?? null));

        $refused = $this->as('POST', $path, ['confirm' => true], actor: $viewer);
        self::assertSame([403, ErrorCode::PermissionRequired->type()], [$this->statusCode(), $refused['type'] ?? null]);

        self::service(Connection::class)->update('events', ['status' => 'draft'], ['id' => $this->eventId]);
        self::em()->clear();
        $draft = $this->tell(null);
        self::assertSame([409, ErrorCode::EventStateInvalid->type(), 'draft'], [$this->statusCode(), $draft['type'] ?? null, $draft['phase'] ?? null]);

        self::service(Connection::class)->update('events', ['status' => 'live'], ['id' => $this->eventId]);
        self::em()->clear();
        self::mockTime(new DateTimeImmutable('2027-01-13T13:20:00+00:00'));
        $finished = $this->tell(null);
        self::assertSame([409, ErrorCode::EventStateInvalid->type(), 'finished'], [$this->statusCode(), $finished['type'] ?? null, $finished['phase'] ?? null]);

        $this->deleteEvent();
        $deleted = $this->tell(null);
        self::assertSame([404, ErrorCode::NotFound->type()], [$this->statusCode(), $deleted['type'] ?? null]);
        $this->work();
        self::assertSame([], $this->emails());
    }

    #[Test]
    public function sharingTablesOffersOnlySeatedComingGuestsTheirOwnTable(): void
    {
        $path = '/api/events/' . $this->eventId . '/seating-plan';
        $this->as('POST', $path, ['roomName' => 'Main hall', 'widthCm' => 2400, 'lengthCm' => 1800]);
        self::assertSame(201, $this->statusCode());
        $ada = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $bisi = $this->invited('Bisi', 'bisi@example.test', '+447700900456');
        $this->agreeToWhatsApp($bisi);
        $chi = $this->invited('Chi', 'chi@example.test');
        $dee = $this->invited('Dee', 'dee@example.test');
        $this->coming($ada);
        $this->coming($bisi);
        $this->coming($chi);

        $first = $this->seatingTable($path);
        $second = $this->seatingTable($path);
        foreach ([[$ada, $first], [$bisi, $second], [$dee, $first]] as [$guest, $table]) {
            $result = $this->as('POST', $path . '/guests/seat', ['guestId' => $guest, 'kind' => 'table', 'placeId' => $table, 'seat' => null, 'justGuest' => true]);
            self::assertSame(200, $this->statusCode(), Json\encode($result));
        }

        $this->as('PATCH', $path . '/sharing', ['shared' => true]);
        self::assertSame(200, $this->statusCode());
        self::assertSame([['kind' => 'tables', 'guests' => 2]], $this->untold()['items']);
        $this->work();
        self::assertSame([], $this->emails());

        $this->as('PATCH', $path . '/sharing', ['shared' => false]);
        self::assertSame(200, $this->statusCode());
        self::assertSame([], $this->untold()['items']);

        $this->as('PATCH', $path . '/sharing', ['shared' => true]);
        $this->as('POST', '/api/events/' . $this->eventId . '/notices', ['kind' => 'tables', 'confirm' => true]);
        self::assertSame(202, $this->statusCode());
        $this->work();

        self::assertCount(2, $this->emails());
        $adaEmail = self::to($this->emails(), 'ada@example.test')->body;
        $bisiEmail = self::to($this->emails(), 'bisi@example.test')->body;
        self::assertStringContainsString("Your table at Amara’s wedding is ready to see.\nYour table: Table 1", $adaEmail);
        self::assertStringContainsString("Your table at Amara’s wedding is ready to see.\nYour table: Table 2", $bisiEmail);
        self::assertStringNotContainsString('Table 2', $adaEmail);
        self::assertStringNotContainsString('Table 1', $bisiEmail);
        $templates = self::service(RecordingWhatsAppSender::class)->templates;
        self::assertCount(1, $templates);
        self::assertSame('Your table at Amara’s wedding is ready to see. Your table: Table 2', $templates[0]['message']->body[2]);
        self::assertSame([], $this->textsTo('+447700900456'));
        self::assertStringContainsString("Your table at Amara's wedding is ready to see.", $this->textTo('+447700900123'));
        self::assertSame([], $this->untold()['items']);
    }

    #[Test]
    public function removingAPickedDishOffersANoticeOnlyToTheAffectedPicker(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $bisi = $this->invited('Bisi', 'bisi@example.test');
        $this->coming($ada);
        $this->coming($bisi);

        $path = '/api/events/' . $this->eventId . '/menu';
        $added = $this->as('POST', $path . '/courses', ['name' => 'Main']);
        self::assertSame(201, $this->statusCode(), Json\encode($added));
        $courseId = Type\string()->coerce($added['courseId'] ?? null);
        $added = $this->as('POST', $path . '/courses/' . $courseId . '/dishes', ['name' => 'Jollof rice', 'onlyForEvent' => true, 'containsNone' => true]);
        self::assertSame(201, $this->statusCode(), Json\encode($added));
        $dishId = Type\string()->coerce($added['dishId'] ?? null);
        self::em()->clear();
        $picker = self::em()->find(Guest::class, $ada) ?? self::fail('no picker');
        $course = self::em()->find(MenuCourse::class, $courseId) ?? self::fail('no course');
        $dish = self::em()->find(MenuDish::class, $dishId) ?? self::fail('no dish');
        self::em()->persist(new MealAnswer($picker, $course, MealAnswerKind::Chosen, $dish, null, [], []));
        self::em()->flush();

        $remove = $path . '/dishes/' . $dishId;
        $refused = $this->as('DELETE', $remove);
        self::assertSame([409, ErrorCode::MenuChangeAsks->type(), 1], [$this->statusCode(), $refused['type'] ?? null, $refused['count'] ?? null]);
        self::assertSame([], $this->untold()['items']);

        $noticeId = Uuid::v7()->toRfc4122();
        $changed = $this->as('DELETE', $remove . '?askAgain=1&noticeId=' . $noticeId);
        self::assertSame(200, $this->statusCode(), Json\encode($changed));
        self::assertSame([['kind' => 'menu', 'guests' => 1]], $this->untold()['items']);
        $this->work();
        self::assertSame([], $this->emails());

        $notice = '/api/events/' . $this->eventId . '/notices';
        self::assertSame(['allTold' => true], $this->as('POST', $notice, ['kind' => 'menu', 'noticeId' => Uuid::v7()->toRfc4122()]));
        $this->as('POST', $notice, ['kind' => 'menu', 'noticeId' => $noticeId, 'confirm' => true]);
        self::assertSame(202, $this->statusCode());
        $this->work();

        self::assertCount(1, $this->emails());
        self::assertStringContainsString('A dish you chose for Amara’s wedding is no longer on the menu. Please choose again.', self::to($this->emails(), 'ada@example.test')->body);
        self::assertStringContainsString("A dish you chose for Amara's wedding is no longer on the menu. Please choose again.", $this->textTo('+447700900123'));
        self::assertSame([], $this->untold()['items']);
    }

    private function coming(string $id): void
    {
        $guest = self::em()->find(Guest::class, $id) ?? self::fail('no guest');
        $guest->reply(GuestReply::Coming, new DateTimeImmutable(), GuestReplySource::Host);
        self::em()->flush();
        self::em()->clear();
    }

    private function seatingTable(string $path): string
    {
        $added = $this->as('POST', $path . '/tables', ['shape' => 'round']);
        self::assertSame(201, $this->statusCode(), Json\encode($added));

        return Type\string()->coerce($added['tableId'] ?? null);
    }

    /** @param list<string> $channels */
    private function assertReceiptChannels(string $id, array $channels): void
    {
        $path = '/api/events/' . $this->eventId . '/messages';
        $rows = Type\vec(Type\shape(['id' => Type\string(), 'channels' => Type\vec(Type\string())], true))->coerce($this->as('GET', $path)['messages'] ?? null);
        $row = Iter\first(Vec\filter($rows, static fn (array $message): bool => $message['id'] === $id));
        self::assertSame($channels, $row['channels'] ?? null);
        self::assertSame($channels, $this->as('GET', $path . '/' . $id)['message']['channels'] ?? null);
    }

    /** @param array<string, mixed> $result */
    private function message(array $result): GuestMessage
    {
        self::em()->clear();

        return self::em()->find(GuestMessage::class, Type\string()->coerce($result['id'] ?? null)) ?? self::fail('no change message');
    }

    /** @return array{items: list<array{kind: string, guests: int}>, guests: int} */
    private function untold(): array
    {
        $body = $this->as('GET', '/api/events/' . $this->eventId . '/notices');
        self::assertSame(200, $this->statusCode(), Json\encode($body));

        $untold = Type\shape(['items' => Type\vec(Type\shape(['kind' => Type\string(), 'guests' => Type\int(), 'line' => Type\string()])), 'guests' => Type\int(), 'name' => Type\nullable(Type\string())])->coerce($body);

        return ['items' => Vec\map($untold['items'], static fn (array $item): array => ['kind' => $item['kind'], 'guests' => $item['guests']]), 'guests' => $untold['guests']];
    }

    /** @return array<string, mixed> */
    private function check(): array
    {
        return $this->as('POST', '/api/events/' . $this->eventId . '/notices', ['confirm' => false]);
    }

    /** @return array<string, mixed> */
    private function tell(?string $note, ?string $key = null): array
    {
        return $this->as('POST', '/api/events/' . $this->eventId . '/notices', ['confirm' => true, 'note' => $note], $key);
    }

    /** @param array<string, mixed> $fields */
    private function edit(array $fields): void
    {
        $version = Type\int()->coerce(self::service(Connection::class)->fetchOne('SELECT version FROM events WHERE id = :id', ['id' => $this->eventId]));
        $body = $this->as('PATCH', '/api/events/' . $this->eventId, $fields, ifMatch: '"' . $version . '"');
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::em()->clear();
    }

    private function act(string $action): void
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/' . $action);
        self::assertSame(200, $this->statusCode(), Json\encode($body));
        self::em()->clear();
    }

    private function linkReplacement(string $guest): mixed
    {
        $body = $this->as('GET', '/api/events/' . $this->eventId . '/guests/' . $guest);
        self::assertSame(200, $this->statusCode());

        return Type\dict(Type\string(), Type\mixed())->coerce($body['guest'] ?? null)['linkReplacement'] ?? null;
    }

    private function replaceGuestLink(string $guest): void
    {
        $this->as('POST', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link/replace');
        self::assertSame(204, $this->statusCode());
    }

    private function replaceGuestLinkWithoutNoticeTracking(string $guest): void
    {
        $this->replaceGuestLink($guest);
        $connection = self::service(Connection::class);
        self::assertSame(1, $connection->executeStatement(
            <<<'SQL'
                UPDATE audit_entries SET changes = '[]'
                WHERE subject_id = :guest AND action = :action AND jsonb_exists(changes::jsonb, :tracked)
                SQL,
            ['guest' => $guest, 'action' => InvitationLinks::REPLACED, 'tracked' => InvitationLinks::TRACKED_NOTICE],
        ));
        self::assertSame(1, $connection->update('guest_pending_notices', ['detail' => null], [
            'event_id' => $this->eventId,
            'guest_id' => $guest,
            'kind' => ChangeLine::LINK,
        ]));
    }

    private function invited(string $name, string $email, ?string $mobile = null): string
    {
        $body = $this->as('POST', '/api/events/' . $this->eventId . '/guests', ['fullName' => $name, 'email' => $email]);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['guest'] ?? null)['id'];

        if (null !== $mobile) {
            self::em()->clear();
            (self::em()->find(Guest::class, $id) ?? self::fail('no guest'))->setMobile($mobile);
            self::em()->flush();
        }

        $this->as('PUT', '/api/events/' . $this->eventId . '/guests/' . $id . '/invitation', ['how' => 'inPerson']);
        self::assertContains($this->statusCode(), [200, 204]);
        self::em()->clear();

        return $id;
    }

    /** @return list<array{id: string, kind: string, text: string, lines: array<string, list<string>>, ...}> */
    private function pageMessages(#[SensitiveParameter] string $token): array
    {
        $this->client->jsonRequest('POST', '/api/guest-links/page', ['token' => $token]);
        self::assertSame(200, $this->statusCode());

        $page = Type\dict(Type\string(), Type\mixed())->coerce(Json\decode((string) $this->client->getResponse()->getContent()));

        return Type\vec(Type\shape([
            'id' => Type\string(),
            'kind' => Type\string(),
            'text' => Type\string(),
            'lines' => Type\dict(Type\string(), Type\vec(Type\string())),
        ], true))->coerce($page['hostMessages'] ?? null);
    }

    private function pageToken(string $guest): string
    {
        $link = $this->as('GET', '/api/events/' . $this->eventId . '/guests/' . $guest . '/link');

        return Str\after(Type\string()->coerce($link['url'] ?? null), '/i/') ?? self::fail('no token');
    }

    private function agreeToWhatsApp(string $id, string $language = 'en'): void
    {
        $guest = self::em()->find(Guest::class, $id) ?? self::fail('no guest');
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $guest->setLanguage($language);
        self::em()->flush();
        self::service(WhatsAppConsents::class)->byHost($guest, $owner, WhatsAppConsentHow::InPerson);
        self::em()->clear();
    }

    private function guestMessageKind(string $guestId): string
    {
        return Type\string()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT kind FROM guest_messages WHERE event_id = :event AND jsonb_exists(change_details, :guest)',
            ['event' => $this->eventId, 'guest' => $guestId],
        ));
    }

    private function work(): void
    {
        $worker = self::service(NotificationWorker::class);
        $steps = 0;

        while ($steps < 50 && $worker->step()) {
            ++$steps;
        }

        self::em()->clear();
    }

    /** @return list<array{delivery: string, recipient: Recipient, notification: RenderedNotification}> */
    private function emails(): array
    {
        return Vec\filter(self::service(RecordingEmailSender::class)->sent, static fn (array $sent): bool => NotificationAudienceKind::Guest === $sent['recipient']->kind);
    }

    /** @param list<array{delivery: string, recipient: Recipient, notification: RenderedNotification}> $emails */
    private static function to(array $emails, string $address): RenderedNotification
    {
        foreach ($emails as $email) {
            if ($address === $email['recipient']->emailAddress) {
                return $email['notification'];
            }
        }

        self::fail('No email to ' . $address);
    }

    private function textTo(string $number): string
    {
        foreach (self::service(RecordingTextMessageSender::class)->sent as $text) {
            if ($number === $text['to']) {
                return $text['body'];
            }
        }

        self::fail('No text to ' . $number);
    }

    /** @return list<string> */
    private function textsTo(string $number): array
    {
        return Vec\map(
            Vec\filter(self::service(RecordingTextMessageSender::class)->sent, static fn (array $text): bool => $number === $text['to']),
            static fn (array $text): string => $text['body'],
        );
    }

    private function deleteEvent(): void
    {
        self::service(Connection::class)->executeStatement('UPDATE events SET deleted_at = NOW() WHERE id = :id', ['id' => $this->eventId]);
        self::em()->clear();
    }

    private function setCredits(int $credits): void
    {
        self::em()->getConnection()->executeStatement(
            'UPDATE billing_accounts SET credit_balance = ? WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$credits, $this->organisation->getId()->toRfc4122()],
        );
    }

    /** @param array<string, mixed> $check */
    private function usedCredits(array $check): int
    {
        return Type\shape(['used' => Type\int()], true)->coerce($check['credits'] ?? null)['used'];
    }

    private function creditBalance(): int
    {
        return Type\int()->coerce(self::service(Connection::class)->fetchOne(
            'SELECT credit_balance FROM billing_accounts WHERE id = (SELECT billing_account_id FROM subscriptions WHERE organisation_id = ?)',
            [$this->organisation->getId()->toRfc4122()],
        ));
    }

    private function live(string $name): string
    {
        $body = $this->as('POST', '/api/orgs/' . $this->organisation->getId()->toRfc4122() . '/events', ['name' => $name, 'type' => 'wedding', 'startsAt' => '2026-12-12T16:00', 'endsAt' => '2026-12-12T23:00', 'timeZone' => 'Europe/London', 'currency' => 'GBP']);
        self::assertSame(201, $this->statusCode(), Json\encode($body));
        $id = Type\shape(['id' => Type\string()], true)->coerce($body['event'] ?? null)['id'];
        self::service(Connection::class)->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $id]);
        $live = $this->as('POST', '/api/events/' . $id . '/make-live');
        self::assertSame(200, $this->statusCode(), Json\encode($live));

        return $id;
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function as(string $method, string $path, ?array $body = null, ?string $key = null, ?string $ifMatch = null, ?User $actor = null): array
    {
        $who = self::em()->find(User::class, ($actor ?? $this->owner)->getId()) ?? self::fail('no user');
        $this->client->request($method, $path, server: [
            'CONTENT_TYPE' => 'application/json',
            'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($who),
            'HTTP_ACCEPT_LANGUAGE' => 'en',
            'HTTP_IDEMPOTENCY_KEY' => $key ?? SecureRandom\string(16),
            ...null === $ifMatch ? [] : ['HTTP_IF_MATCH' => $ifMatch],
        ], content: null === $body ? null : Json\encode($body));
        $raw = (string) $this->client->getResponse()->getContent();

        return '' === $raw ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($raw));
    }

    private function statusCode(): int
    {
        return $this->client->getResponse()->getStatusCode();
    }
}
