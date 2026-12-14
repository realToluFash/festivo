<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\GuestMessages\WhatsAppConsents;
use App\Domain\Messaging\Model\Recipient;
use App\Domain\Messaging\Model\RenderedNotification;
use App\Domain\Messaging\NotificationWorker;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\UserRegistrar;
use App\Domain\User\Verification\RecordingTextMessageSender;
use App\Domain\User\Verification\RecordingWhatsAppSender;
use App\Entity\Guest;
use App\Entity\Organisation;
use App\Entity\User;
use App\Enum\GuestReply;
use App\Enum\GuestReplySource;
use App\Enum\NotificationAudienceKind;
use App\Enum\WhatsAppConsentHow;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Traits\OnboardsAccounts;
use DateTimeImmutable;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Math;
use Psl\SecureRandom;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\Clock\Test\ClockSensitiveTrait;

/** sc-4330: a change guests rely on is offered to the guests it affects, never sent by itself, and nobody is told the same change twice. */
final class ChangeNoticesTest extends ApiTestCase
{
    use ClockSensitiveTrait;
    use OnboardsAccounts;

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
        self::assertStringNotContainsString('umbrella', $text);
        self::assertSame([], $this->untold()['items'], 'told, the banner is gone');
        self::assertSame('change', $this->guestMessageKind($ada));
    }

    #[Test]
    public function aGuestWhoAgreedToWhatsAppIsTextedAndSentNoWhatsApp(): void
    {
        $ada = $this->invited('Ada', 'ada@example.test', '+447700900123');
        $guest = self::em()->find(Guest::class, $ada) ?? self::fail('no guest');
        self::service(WhatsAppConsents::class)->byHost($guest, self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner'), WhatsAppConsentHow::InPerson);
        self::em()->clear();
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        $check = $this->check();
        self::assertSame(1, $check['toldByTexts'] ?? null);
        self::assertSame(0, $check['toldByWhatsApp'] ?? null);

        $this->tell(null);
        $this->work();

        self::assertStringContainsString('The start time is now 17:30 (was 16:00).', $this->textTo('+447700900123'));
        self::assertSame([], self::service(RecordingWhatsAppSender::class)->templates, 'WhatsApp waits for its own template (sc-171830)');
    }

    #[Test]
    public function atNightAStartTimeChangeWaitsForTheMorningAndACallOffIsTextedAtOnce(): void
    {
        self::mockTime(new DateTimeImmutable('2026-11-21T23:30:00+00:00'));
        $this->invited('Ada', 'ada@example.test', '+447700900123');
        $this->edit(['startsAt' => '2026-12-12T17:30']);

        self::assertSame(1, $this->check()['textsWaiting'] ?? null);
        $this->tell(null);
        $this->work();
        self::assertSame([], $this->textsTo('+447700900123'), 'a field change three weeks out waits for 09:00');

        $this->act('end');
        self::assertSame(0, $this->check()['textsWaiting'] ?? null);
        $this->tell(null);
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

        self::assertSame('Called off: Amara’s wedding', self::to($this->emails(), 'ada@example.test')->subject);
        self::assertStringContainsString("Amara's wedding has been called off. It won't go ahead.", $this->textTo('+447700900123'));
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
    private function as(string $method, string $path, ?array $body = null, ?string $key = null, ?string $ifMatch = null): array
    {
        $who = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no user');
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
