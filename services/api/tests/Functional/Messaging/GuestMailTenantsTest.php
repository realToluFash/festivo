<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\Channel\EmailSender;
use App\Domain\Messaging\Interfaces\MailTenantProvidingInterface;
use App\Domain\Messaging\Mail\MailTenantProvisioner;
use App\Domain\Messaging\Mail\MemberEmailHtml;
use App\Domain\Messaging\Mail\OrganisationMailTenants;
use App\Domain\Organisation\OrganisationFounder;
use App\Domain\User\Mail\UserMailer;
use App\Domain\User\UserRegistrar;
use App\Entity\User;
use App\Enum\AccountMail;
use App\Tests\ApiTestCase;
use App\Tests\Double\Messaging\RecordingEmailSender;
use App\Tests\Double\Messaging\SesMailer;
use App\Tests\Fixtures\Ses\SesEvent;
use App\Tests\Fixtures\Ses\SnsPost;
use App\Tests\Traits\OnboardsAccounts;
use Doctrine\DBAL\Connection;
use Lexik\Bundle\JWTAuthenticationBundle\Services\JWTTokenManagerInterface;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Psr\Log\NullLogger;

/** Two organisations write to one guest's address through SES, each as its own tenant (sc-218916). */
final class GuestMailTenantsTest extends ApiTestCase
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
        $this->ses = new SesMailer(self::service(OrganisationMailTenants::class));
        self::service(RecordingEmailSender::class)->through = new EmailSender($this->ses, 'no-reply@mail.soirely.com', self::service(MemberEmailHtml::class));
    }

    #[Test]
    public function eachOrganisationsGuestsAreWrittenToThroughItsOwnTenantWhetherOlderThanTheMoveOrNewer(): void
    {
        $older = $this->eventOf('Older Events');
        self::assertSame(['org-' . $older['organisation']], $this->provision());
        $newer = $this->eventOf('Newer Events');
        self::assertSame(['org-' . $newer['organisation']], $this->provision(), 'one that has a tenant is not made another');

        foreach ([$older, $newer] as $which => $event) {
            $delivery = $this->send($event['event']);

            self::assertSame(['sent', null], $this->state($delivery));
            self::assertSame(
                ['guests', 'org-' . $event['organisation'], ['delivery' => $delivery, 'organisation' => $event['organisation']], [self::GUEST]],
                [$this->ses->sent[$which]['set'], $this->ses->sent[$which]['tenant'], $this->ses->sent[$which]['tags'], $this->ses->sent[$which]['to']],
            );
        }
    }

    /** @return iterable<string, array{?string}> */
    public static function unusable(): iterable
    {
        yield 'none yet' => [null];
        yield 'not a tenant name' => ['org one'];
    }

    #[Test]
    #[DataProvider('unusable')]
    public function withoutAUsableTenantNothingIsSubmittedAndTheDeliveryEndsFailed(?string $tenant): void
    {
        $event = $this->eventOf('Older Events');
        self::connection()->executeStatement('UPDATE organisations SET mail_tenant = :tenant WHERE id = :id', ['tenant' => $tenant, 'id' => $event['organisation']]);

        $delivery = $this->send($event['event']);
        self::assertSame(['pending', null], $this->state($delivery));

        for ($attempt = 2; $attempt <= 5; ++$attempt) {
            self::connection()->executeStatement("UPDATE notification_deliveries SET next_attempt_at = NOW() - INTERVAL '2 seconds' WHERE id = :id", ['id' => $delivery]);
            self::drainNotifications();
        }

        self::assertSame(['failed', null], $this->state($delivery));
        self::assertSame([], $this->ses->sent);
    }

    #[Test]
    public function aComplaintToOneOrganisationStopsItAloneAndSignInCodesStillGo(): void
    {
        $a = $this->eventOf('A Events');
        $b = $this->eventOf('B Events');
        $this->provision();
        $first = $this->send($a['event']);

        $this->report(SesEvent::complaint($first, self::GUEST, $b['organisation']));
        self::assertSame(['sent', null], $this->state($first), "another organisation's tag is no match");
        $this->report(SesEvent::complaint($first, 'someone-else@example.test', $a['organisation']));
        self::assertSame(['sent', null], $this->state($first), 'nor is another address');

        $this->report(SesEvent::complaint($first, self::GUEST, $a['organisation']));
        $this->report(SesEvent::complaint($first, self::GUEST, $a['organisation']));
        self::assertSame(['sent', 'complained'], $this->state($first));
        self::assertSame(1, self::connection()->fetchOne('SELECT COUNT(*) FROM guest_suppressions'));

        self::assertSame(['failed', 'complained'], $this->outcome($this->send($a['event'])));
        self::assertSame(['sent', null], $this->outcome($this->send($b['event'])));

        self::connection()->transactional(static fn () => self::service(UserMailer::class)->send(AccountMail::Ownership, self::GUEST, 'en', 'ownershipTransferred.subject', ['Body.']));
        self::drainNotifications();

        self::assertSame(
            [['guests', 'org-' . $a['organisation']], ['guests', 'org-' . $b['organisation']], ['account', null]],
            Vec\map($this->ses->sent, static fn (array $sent): array => [$sent['set'], $sent['tenant']]),
        );
    }

    #[Test]
    public function anAddressOneTenantsListHoldsIsNotSentAndIsStillWrittenToByTheOther(): void
    {
        $a = $this->eventOf('A Events');
        $b = $this->eventOf('B Events');
        $this->provision();
        $refused = $this->send($a['event']);
        $event = SesEvent::bounce($refused, self::GUEST, $a['organisation'], subType: 'OnTenantSuppressionList');

        $this->report($event);
        $this->report($event);

        self::assertSame(['failed', 'provider_blocked'], $this->outcome($refused));
        self::assertSame(0, self::connection()->fetchOne('SELECT COUNT(*) FROM email_suppressions'));
        self::assertSame(0, self::connection()->fetchOne('SELECT COUNT(*) FROM guest_suppressions'));
        self::assertSame(['sent', null], $this->outcome($this->send($b['event'])));
    }

    /** @return list<string> the tenants made */
    private function provision(): array
    {
        $tenants = new class implements MailTenantProvidingInterface {
            /** @var list<string> */
            public array $made = [];

            public function hasTenants(): bool
            {
                return true;
            }

            public function provide(string $tenant): void
            {
                $this->made[] = $tenant;
            }
        };
        new MailTenantProvisioner(self::connection(), $tenants, new NullLogger())->run();

        return $tenants->made;
    }

    /** @return array{organisation: string, event: string} a live event with one guest */
    private function eventOf(string $name): array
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

        return ['organisation' => $id, 'event' => $eventId];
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
