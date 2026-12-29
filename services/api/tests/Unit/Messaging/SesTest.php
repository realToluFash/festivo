<?php

declare(strict_types=1);

namespace App\Tests\Unit\Messaging;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Domain\Messaging\Mail\OrganisationMailTenants;
use App\Enum\MailStream;
use App\Integrations\Ses\SesAccount;
use App\Integrations\Ses\SesInboundMail;
use App\Integrations\Ses\SesTenants;
use App\Tests\Double\Messaging\SesMailer;
use Doctrine\DBAL\Connection;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Json;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mailer\Exception\InvalidArgumentException;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\Mailer\Header\MetadataHeader;
use Symfony\Component\Mime\Email;

final class SesTest extends TestCase
{
    private const string IDENTITY = 'arn:aws:ses:eu-west-1:123456789012:identity/mail.soirely.com';

    /** @return iterable<string, array{MailStream}> */
    public static function membersStreams(): iterable
    {
        yield 'account' => [MailStream::Account];
        yield 'notifications' => [MailStream::Notifications];
    }

    #[Test]
    #[DataProvider('membersStreams')]
    public function aMembersEmailGoesToIrelandOnItsConfigurationSetWithItsDeliveryAndNoTenant(MailStream $stream): void
    {
        $ses = $this->ses();

        $ses->send($this->email($stream));

        self::assertCount(1, $ses->sent);
        self::assertSame('https://email.eu-west-1.amazonaws.com/v2/email/outbound-emails', $ses->sent[0]['url']);
        self::assertSame([$stream->value, null, ['delivery' => 'd-1'], ['ada@example.test']], [$ses->sent[0]['set'], $ses->sent[0]['tenant'], $ses->sent[0]['tags'], $ses->sent[0]['to']]);
        self::assertStringContainsString('From: no-reply@mail.soirely.com', $ses->sent[0]['raw']);
        self::assertStringNotContainsString(MailStream::HEADER, $ses->sent[0]['raw']);
        self::assertStringNotContainsString('X-Metadata', $ses->sent[0]['raw']);
    }

    #[Test]
    public function anEmailThatNamesNoStreamIsNotSent(): void
    {
        $ses = $this->ses();
        $email = $this->email(MailStream::Account);
        $email->getHeaders()->remove(MailStream::HEADER);

        try {
            $ses->send($email);
            self::fail('It was sent.');
        } catch (TransportException) {
            self::assertSame([], $ses->sent);
        }
    }

    #[Test]
    public function aRefusalKeepsItsCodeAndNotSesWordsWhichCanNameTheAddress(): void
    {
        $this->expectExceptionObject(new TransportException('SES refused the email: MessageRejected.', 400));

        $this->ses(SesMailer::refused('MessageRejected'))->send($this->email(MailStream::Account));
    }

    /** @return iterable<string, array{string}> */
    public static function badAccounts(): iterable
    {
        yield 'another region' => ['ses+api://key:secret@default?region=us-east-1'];
        yield 'no secret' => ['ses+api://key@default'];
    }

    #[Test]
    #[DataProvider('badAccounts')]
    public function anAccountOutsideIrelandOrWithoutItsSecretIsRefused(string $dsn): void
    {
        $this->expectException(InvalidArgumentException::class);

        new SesAccount($dsn)->configuration();
    }

    #[Test]
    public function aTenantKeepsItsOwnSuppressionListAndMayUseTheDomainAndTheGuestsSet(): void
    {
        $asked = [];
        $tenants = $this->tenants($asked, []);

        $tenants->provide('org-1');

        self::assertSame([
            ['/v2/email/tenants', ['TenantName' => 'org-1', 'SuppressionAttributes' => ['SuppressionScope' => 'TENANT', 'SuppressedReasons' => ['BOUNCE', 'COMPLAINT']]]],
            ['/v2/email/tenants/resources', ['TenantName' => 'org-1', 'ResourceArn' => self::IDENTITY]],
            ['/v2/email/tenants/resources', ['TenantName' => 'org-1', 'ResourceArn' => 'arn:aws:ses:eu-west-1:123456789012:configuration-set/guests']],
        ], $asked);
    }

    #[Test]
    public function aTenantHalfMadeBeforeIsFinishedAndAnyOtherRefusalIsReported(): void
    {
        $asked = [];
        $this->tenants($asked, [SesMailer::refused('AlreadyExistsException'), SesMailer::refused('AlreadyExistsException')])->provide('org-1');
        self::assertCount(3, $asked);

        $this->expectException(MailProviderUnavailable::class);
        $this->tenants($asked, [SesMailer::refused('LimitExceededException')])->provide('org-1');
    }

    #[Test]
    public function mailSesReceivedIsReadFromItsBucketInIreland(): void
    {
        $asked = '';
        $client = new MockHttpClient(static function (string $method, string $url) use (&$asked): MockResponse {
            $asked = $method . ' ' . $url;

            return new MockResponse("From: ada@example.test\r\n\r\nHello");
        });

        $raw = new SesInboundMail(new SesAccount(SesMailer::DSN), $client, 'mail-inbound')->read('0a1b2c');

        self::assertSame("From: ada@example.test\r\n\r\nHello", \stream_get_contents($raw));
        self::assertSame('GET https://mail-inbound.s3.eu-west-1.amazonaws.com/0a1b2c', $asked);
    }

    #[Test]
    public function mailThatCannotBeReadIsAskedForAgainLater(): void
    {
        $this->expectException(MailProviderUnavailable::class);

        new SesInboundMail(new SesAccount(SesMailer::DSN), new MockHttpClient(new MockResponse('', ['http_code' => 503])), 'mail-inbound')->read('0a1b2c');
    }

    /**
     * @param list<array{string, mixed}> $asked
     * @param list<MockResponse>         $answers
     */
    private function tenants(array &$asked, array $answers): SesTenants
    {
        $client = new MockHttpClient(static function (string $method, string $url, array $options) use (&$asked, &$answers): MockResponse {
            $asked[] = [Type\string()->coerce(\parse_url($url, \PHP_URL_PATH)), Json\decode(Type\string()->coerce($options['body']))];

            return \array_shift($answers) ?? new MockResponse('{}');
        });

        return new SesTenants(new SesAccount(SesMailer::DSN), $client, self::IDENTITY);
    }

    private function ses(MockResponse ...$answers): SesMailer
    {
        return new SesMailer(new OrganisationMailTenants($this->createStub(Connection::class)), Vec\values($answers));
    }

    private function email(MailStream $stream): Email
    {
        $email = new Email()->from('no-reply@mail.soirely.com')->to('ada@example.test')->subject('Hello')->text('Hello');
        $email->getHeaders()->addTextHeader(MailStream::HEADER, $stream->value);
        $email->getHeaders()->add(new MetadataHeader('delivery', 'd-1'));

        return $email;
    }
}
