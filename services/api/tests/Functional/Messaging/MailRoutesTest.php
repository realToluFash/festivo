<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\Channel\EmailSender;
use App\Domain\Messaging\Mail\MemberEmailHtml;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\UserRegistrar;
use App\Entity\User;
use App\Enum\AccountMail;
use App\Enum\MailEventKind;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Double\Messaging\RefusedMidSendEmailSender;
use App\Tests\Double\Messaging\SesMailer;
use App\Tests\Fixtures\Ses\SesEvent;
use App\Tests\Fixtures\Ses\SnsPost;
use App\Tests\Traits\OnboardsAccounts;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\Attributes\TestWith;
use Psl\Json;
use Psl\Type;
use Psl\Vec;

/** What one address's bounces, complaints and refusals on one route of SES mean for the others, with SES keeping no list of its own for the account (sc-218916). */
final class MailRoutesTest extends ApiTestCase
{
    use OnboardsAccounts;

    private const string GUEST = 'emeka@example.test';

    /** @mago-expect lint:no-literal-password */
    private const string PASSWORD = 'a decent passphrase';

    private User $owner;

    private SesMailer $ses;

    protected function setUp(): void
    {
        parent::setUp();
        $this->client->disableReboot();
        $this->owner = self::service(UserRegistrar::class)->register('owner@ire.events', 'Person', self::PASSWORD)->user;
        self::onboard($this->owner, withOrganisation: false);
        self::drainNotifications();
        $this->ses = new SesMailer();
        self::service(RecordingEmailSender::class)->through = new EmailSender($this->ses, 'no-reply@mail.soirely.com', self::service(MemberEmailHtml::class));
    }

    #[Test]
    #[TestWith([MailEventKind::HardBounce])]
    #[TestWith([MailEventKind::Complaint])]
    public function anAccountEmailThatBouncesOrIsReportedStopsOtherMemberMailAndNoSignInCode(MailEventKind $kind): void
    {
        $first = $this->account(AccountMail::NewDevice);
        $this->report(MailEventKind::Complaint === $kind ? SesEvent::complaint($first, self::GUEST) : SesEvent::bounce($first, self::GUEST));

        self::assertSame('cancelled', $this->outcome($this->account(AccountMail::Ownership))[0]);
        self::assertSame(['sent', null], $this->outcome($this->account(AccountMail::VerificationCode)));
        self::assertSame(['account', 'account'], $this->sets());
    }

    #[Test]
    public function aComplaintToOneOrganisationStopsItAloneAndSignInCodesStillGo(): void
    {
        $a = $this->eventOf('A Events');
        $b = $this->eventOf('B Events');
        $first = $this->send($a);

        $this->report(SesEvent::complaint($first, 'someone-else@example.test'));
        self::assertSame(['sent', null], $this->state($first), 'another address is no match');

        $this->report(SesEvent::complaint($first, self::GUEST));
        $this->report(SesEvent::complaint($first, self::GUEST));
        self::assertSame(['sent', 'complained'], $this->state($first));
        self::assertSame(1, $this->rowsOf('guest_suppressions'));

        self::assertSame(['failed', 'complained'], $this->outcome($this->send($a)));
        self::assertSame(['sent', null], $this->outcome($this->send($b)));
        self::assertSame(['sent', null], $this->outcome($this->account(AccountMail::VerificationCode)));
        self::assertSame(['guests', 'guests', 'account'], $this->sets());
    }

    #[Test]
    public function aGuestsHardBounceMarksTheirAddressAndSignInCodesStillGo(): void
    {
        $event = $this->eventOf('A Events');
        $first = $this->send($event);

        $this->report(SesEvent::bounce($first, self::GUEST));

        self::assertSame(['sent', 'bounced'], $this->state($first));
        self::assertNotNull(self::connection()->fetchOne('SELECT email_bouncing_at FROM guests WHERE event_id = :event', ['event' => $event]));
        self::assertSame('failed', $this->outcome($this->send($event))[0]);
        self::assertSame(['sent', null], $this->outcome($this->account(AccountMail::VerificationCode)));
        self::assertSame(['guests', 'account'], $this->sets());
    }

    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function aRefusalBySesOwnListIsNotSentNeverRetriedAndStopsNothing(bool $toGuest): void
    {
        $event = $this->eventOf('A Events');
        $send = fn (): string => $toGuest ? $this->send($event) : $this->account(AccountMail::Ownership);
        $refused = $send();
        $report = SesEvent::bounce($refused, self::GUEST, subType: 'Suppressed');

        $this->report($report);
        $this->report($report);
        self::drainNotifications();

        self::assertSame(['failed', 'provider_blocked'], $this->outcome($refused));
        self::assertSame(['failed', null], $this->state($refused));
        self::assertCount(1, $this->ses->sent);
        self::assertSame([0, 0], [$this->rowsOf('email_suppressions'), $this->rowsOf('guest_suppressions')]);
        self::assertSame(0, self::connection()->fetchOne('SELECT COUNT(*) FROM guests WHERE email_bouncing_at IS NOT NULL'));
        self::assertSame(['sent', null], $this->outcome($send()));
    }

    #[Test]
    #[TestWith([true])]
    #[TestWith([false])]
    public function aRefusalReportedBeforeTheSendIsRecordedStaysNotSent(bool $toGuest): void
    {
        $event = $this->eventOf('A Events');
        $sender = self::service(RecordingEmailSender::class);
        $sender->through = new RefusedMidSendEmailSender($sender->through ?? self::fail('no sender'), self::service(MailWebhook::class));

        $refused = $toGuest ? $this->send($event) : $this->account(AccountMail::Ownership);
        self::drainNotifications();

        self::assertSame(['failed', 'provider_blocked'], $this->outcome($refused));
        self::assertCount(1, $this->ses->sent);
    }

    #[Test]
    public function aGuestsEmailIsTaggedWithItsDeliveryAndNothingElse(): void
    {
        $delivery = $this->send($this->eventOf('A Events'));

        self::assertSame([['delivery' => $delivery]], Vec\map($this->ses->sent, static fn (array $sent): array => $sent['tags']));
    }

    /** @return string its delivery */
    private function account(AccountMail $mail): string
    {
        self::connection()->transactional(static fn () => self::service(UserMailer::class)->send($mail, self::GUEST, 'en', 'ownershipTransferred.subject', ['Body.']));
        self::drainNotifications();

        return Type\string()->coerce(self::connection()->fetchOne('SELECT id FROM notification_deliveries WHERE type = :type ORDER BY created_at DESC, id DESC LIMIT 1', ['type' => $mail->typeName()]));
    }

    /** @return list<?string> the configuration set of each email SES was given */
    private function sets(): array
    {
        return Vec\map($this->ses->sent, static fn (array $sent): ?string => $sent['set']);
    }

    private function rowsOf(string $table): int
    {
        return Type\int()->coerce(self::connection()->fetchOne('SELECT COUNT(*) FROM ' . $table));
    }

    /** @return string a live event with one guest */
    private function eventOf(string $name): string
    {
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $organisation = self::service(OrganisationFounder::class)->found($owner, $name, 'NG', 'Africa/Lagos');
        self::em()->flush();
        $id = $organisation->getId()->toRfc4122();
        $event = $this->post('/api/orgs/' . $id . '/events', ['name' => 'The wedding', 'type' => 'wedding', 'startsAt' => '2030-11-14T16:00', 'endsAt' => '2030-11-15T02:00', 'timeZone' => 'Africa/Lagos', 'currency' => 'NGN'], 201);
        $eventId = Type\shape(['id' => Type\string()], true)->coerce($event['event'] ?? null)['id'];
        // What the owner is sent for founding it goes first, and is not what these tests read.
        self::drainNotifications();
        $this->ses->sent = [];
        self::connection()->executeStatement('UPDATE events SET hosts = :hosts WHERE id = :id', ['hosts' => '["Funmi Adeyemi"]', 'id' => $eventId]);
        $this->post('/api/events/' . $eventId . '/make-live', null, 200);
        $this->post('/api/events/' . $eventId . '/guests', ['fullName' => 'Emeka Nwosu', 'email' => self::GUEST, 'companions' => []], 201);

        return $eventId;
    }

    /** @return string its delivery to the guest */
    private function send(string $eventId): string
    {
        $sent = $this->post('/api/events/' . $eventId . '/messages', ['audience' => 'all', 'message' => 'Dinner starts at seven.'], 202);
        self::drainNotifications();

        return Type\string()->coerce(self::connection()->fetchOne('SELECT id FROM notification_deliveries WHERE source_id = :id', ['id' => $sent['id']]));
    }

    /** @param array<string, mixed> $event */
    private function report(array $event): void
    {
        $this->client->request('POST', '/api/webhooks/mail', content: SnsPost::notification($event, SnsPost::EVENTS));
        self::assertResponseStatusCodeSame(200);
    }

    /**
     * @param array<string, mixed>|null $body
     *
     * @return array<string, mixed>
     */
    private function post(string $path, ?array $body, int $expected): array
    {
        $owner = self::em()->find(User::class, $this->owner->getId()) ?? self::fail('no owner');
        $this->client->request('POST', $path, server: ['CONTENT_TYPE' => 'application/json', 'HTTP_AUTHORIZATION' => 'Bearer ' . self::service(JWTTokenManagerInterface::class)->create($owner)], content: null === $body ? null : Json\encode($body));
        $answer = (string) $this->client->getResponse()->getContent();
        self::assertSame($expected, $this->client->getResponse()->getStatusCode(), $answer);

        return '' === $answer ? [] : Type\dict(Type\string(), Type\mixed())->coerce(Json\decode($answer));
    }

    /** @return array{?string, ?string} its status and the provider's report */
    private function state(string $delivery): array
    {
        return $this->columns($delivery, 'provider_report');
    }

    /** @return array{?string, ?string} its status and why it was not sent */
    private function outcome(string $delivery): array
    {
        return $this->columns($delivery, 'not_sent_reason');
    }

    /** @return array{?string, ?string} */
    private function columns(string $delivery, string $column): array
    {
        $row = Type\dict(Type\string(), Type\nullable(Type\string()))->coerce(self::connection()->fetchAssociative('SELECT status, ' . $column . ' FROM notification_deliveries WHERE id = :id', ['id' => $delivery]));

        return [$row['status'], $row[$column]];
    }

    private static function connection(): Connection
    {
        return self::service(Connection::class);
    }
}
