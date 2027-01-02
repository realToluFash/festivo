<?php

declare(strict_types=1);

namespace App\Tests\Functional\Messaging;

use App\Domain\Messaging\Controller\MailWebhookController;
use App\Domain\Messaging\EmailAddressHash;
use App\Domain\Messaging\EmailSuppressions;
use App\Domain\Messaging\Interfaces\SnsEndpointInterface;
use App\Domain\Messaging\Webhook\MailWebhook;
use App\Domain\Messaging\Webhook\SnsGate;
use App\Domain\User\Mail\UserMailer;
use App\Enum\AccountMail;
use App\Tests\ApiTestCase;
use App\Tests\Fixtures\Ses\SesEvent;
use App\Tests\Fixtures\Ses\SnsPost;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use Psl\Type;
use Symfony\Component\HttpFoundation\Request;

final class MailWebhookTest extends ApiTestCase
{
    #[Test]
    public function aDeliveryIsRecordedOnItsDelivery(): void
    {
        $delivery = $this->sentTo('ada@example.test');

        $this->report(SesEvent::delivery($delivery, 'ada@example.test'));

        self::assertResponseStatusCodeSame(200);
        self::assertSame(['sent', 'delivered'], $this->state($delivery));
        self::assertNotNull(self::connection()->fetchOne('SELECT provider_reported_at FROM notification_deliveries WHERE id = :id', ['id' => $delivery]));
        self::assertFalse(self::isSuppressed('ada@example.test'));
    }

    #[Test]
    public function aHardBounceIsRecordedWithItsCodeAndSuppressesTheAddress(): void
    {
        $delivery = $this->sentTo('ada@example.test');

        $this->report(SesEvent::bounce($delivery, 'Ada@example.test', at: 'forwarded@elsewhere.test'));

        self::assertResponseStatusCodeSame(200);
        self::assertSame(['sent', 'bounced'], $this->state($delivery));
        self::assertSame('5.1.1', self::connection()->fetchOne('SELECT provider_code FROM notification_deliveries WHERE id = :id', ['id' => $delivery]));
        self::assertSame([self::service(EmailAddressHash::class)->of('ada@example.test')], self::connection()->fetchFirstColumn('SELECT address_hash FROM email_suppressions'));
    }

    #[Test]
    public function aComplaintIsRecordedSuppressesAndIsNotUndoneByALaterDelivery(): void
    {
        $delivery = $this->sentTo('ada@example.test');

        $this->report(SesEvent::complaint($delivery, 'ada@example.test'));
        $this->report(SesEvent::delivery($delivery, 'ada@example.test'));

        self::assertSame(['sent', 'complained'], $this->state($delivery));
        self::assertTrue(self::isSuppressed('ada@example.test'));
    }

    #[Test]
    public function theSameReportAgainChangesNothing(): void
    {
        $delivery = $this->sentTo('ada@example.test');
        $bounce = SesEvent::bounce($delivery, 'ada@example.test');
        $this->report($bounce);
        self::service(EmailSuppressions::class)->lift('ada@example.test');
        $before = self::rows();

        $this->report($bounce);

        self::assertResponseStatusCodeSame(200);
        self::assertSame($before, self::rows());
        self::assertFalse(self::isSuppressed('ada@example.test'), 'an address proved since is not stopped again');
    }

    #[Test]
    public function aSoftBounceReportedThreeTimesCountsOnce(): void
    {
        $delivery = $this->sentTo('ada@example.test');

        for ($time = 1; $time <= 3; ++$time) {
            $this->report(SesEvent::bounce($delivery, 'ada@example.test', type: 'Transient', subType: 'MailboxFull'));
            self::assertResponseStatusCodeSame(200);
        }

        self::assertSame(['sent', null], $this->state($delivery));
        self::assertSame(1, self::connection()->fetchOne('SELECT in_a_row FROM email_soft_bounces'));
        self::assertFalse(self::isSuppressed('ada@example.test'));
    }

    #[Test]
    public function aRefusalReportedAgainRepairsADeliveryLeftSent(): void
    {
        $delivery = $this->sentTo('ada@example.test');
        self::connection()->executeStatement("UPDATE notification_deliveries SET not_sent_reason = 'provider_blocked' WHERE id = :id", ['id' => $delivery]);

        $this->report(SesEvent::bounce($delivery, 'ada@example.test', subType: 'Suppressed'));

        self::assertSame(['failed', null], $this->state($delivery));
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function mismatched(): iterable
    {
        yield 'a delivery nobody made' => [SesEvent::bounce('0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b', 'ada@example.test')];
        yield 'no delivery id' => [SesEvent::bounce('ada', 'ada@example.test')];
    }

    /** @param array<string, mixed> $event */
    #[Test]
    #[DataProvider('mismatched')]
    public function aReportThatMatchesNoDeliveryTouchesNothing(array $event): void
    {
        $this->sentTo('ada@example.test');
        $before = self::rows();

        $this->report($event);

        self::assertResponseStatusCodeSame(200);
        self::assertSame($before, self::rows());
        self::assertSame(0, self::connection()->fetchOne('SELECT COUNT(*) FROM email_suppressions'));
    }

    /** @return iterable<string, array{array<string, string>}> */
    public static function forgeries(): iterable
    {
        yield 'a body changed since' => [['Message' => '{}']];
        yield 'another signature' => [['Signature' => 'bm90IGl0']];
        yield 'a signature that is not base64' => [['Signature' => '***']];
        yield 'the older, SHA-1 signature' => [['SignatureVersion' => '1']];
        yield "somebody else's certificate" => [['SigningCertURL' => 'https://sns.eu-west-1.amazonaws.com.evil.test/SimpleNotificationService-0.pem']];
        yield 'another type' => [['Type' => 'Other']];
    }

    /** @param array<string, string> $changed */
    #[Test]
    #[DataProvider('forgeries')]
    public function whatSnsDidNotSignIsRefusedAndChangesNothing(array $changed): void
    {
        $delivery = $this->sentTo('ada@example.test');

        $this->post(SnsPost::notification(SesEvent::bounce($delivery, 'ada@example.test'), SnsPost::EVENTS, $changed));

        self::assertResponseStatusCodeSame(401);
        self::assertSame(['sent', null], $this->state($delivery));
        self::assertFalse(self::isSuppressed('ada@example.test'));
    }

    #[Test]
    public function anotherTopicAnUnsetTopicAndPlainWordsAreRefused(): void
    {
        $delivery = $this->sentTo('ada@example.test');
        $bounce = SesEvent::bounce($delivery, 'ada@example.test');

        $this->post(SnsPost::notification($bounce, SnsPost::INBOUND));
        self::assertResponseStatusCodeSame(401);
        $this->post('hello');
        self::assertResponseStatusCodeSame(401);

        $controller = new MailWebhookController(self::service(SnsGate::class), self::service(SnsEndpointInterface::class), self::service(MailWebhook::class), '');
        foreach ([SnsPost::EVENTS, ''] as $topic) {
            self::assertSame(401, $controller->report(Request::create('/api/webhooks/mail', 'POST', content: SnsPost::notification($bounce, $topic)))->getStatusCode());
        }

        self::assertSame(['sent', null], $this->state($delivery));
    }

    private function sentTo(string $address): string
    {
        self::connection()->transactional(static fn () => self::service(UserMailer::class)->send(AccountMail::Ownership, $address, 'en', 'ownershipTransferred.subject', ['Body.']));
        self::drainNotifications();

        return Type\string()->coerce(self::connection()->fetchOne("SELECT id FROM notification_deliveries WHERE status = 'sent' ORDER BY created_at DESC LIMIT 1"));
    }

    /** @param array<string, mixed> $event */
    private function report(array $event): void
    {
        $this->post(SnsPost::notification($event, SnsPost::EVENTS));
    }

    private function post(string $content): void
    {
        $this->client->request('POST', '/api/webhooks/mail', server: ['CONTENT_TYPE' => 'text/plain; charset=UTF-8'], content: $content);
    }

    /** @return array{?string, ?string} its status and the provider's report */
    private function state(string $delivery): array
    {
        $row = Type\shape(['status' => Type\string(), 'provider_report' => Type\nullable(Type\string())])->coerce(
            self::connection()->fetchAssociative('SELECT status, provider_report FROM notification_deliveries WHERE id = :id', ['id' => $delivery]),
        );

        return [$row['status'], $row['provider_report']];
    }

    /** @return list<array<string, mixed>> */
    private static function rows(): array
    {
        return self::connection()->fetchAllAssociative('SELECT * FROM notification_deliveries ORDER BY id');
    }

    private static function isSuppressed(string $address): bool
    {
        return self::service(EmailSuppressions::class)->isSuppressed($address);
    }

    private static function connection(): Connection
    {
        return self::service(Connection::class);
    }
}
