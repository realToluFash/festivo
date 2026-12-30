<?php

declare(strict_types=1);

namespace App\Tests\Unit\Messaging;

use App\Domain\Messaging\Exception\MailProviderUnavailable;
use App\Enum\MailStream;
use App\Integrations\Ses\SesAccount;
use App\Integrations\Ses\SesInboundMail;
use App\Tests\Double\Messaging\SesMailer;
use DateTimeImmutable;
use Monolog\Formatter\JsonFormatter;
use Monolog\Handler\TestHandler;
use Monolog\Level;
use Monolog\Logger;
use Monolog\LogRecord;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Psl\Vec;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mailer\Exception\InvalidArgumentException;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\Mailer\Header\MetadataHeader;
use Symfony\Component\Mime\Email;

final class SesTest extends TestCase
{
    /** @return iterable<string, array{MailStream}> */
    public static function streams(): iterable
    {
        yield 'account' => [MailStream::Account];
        yield 'notifications' => [MailStream::Notifications];
        yield 'guests' => [MailStream::Guests];
    }

    #[Test]
    #[DataProvider('streams')]
    public function anEmailGoesToIrelandOnItsConfigurationSetTaggedWithItsDeliveryAlone(MailStream $stream): void
    {
        $ses = $this->ses();

        $ses->send($this->email($stream));

        self::assertCount(1, $ses->sent);
        self::assertSame('https://email.eu-west-1.amazonaws.com/v2/email/outbound-emails', $ses->sent[0]['url']);
        self::assertSame([$stream->value, ['delivery' => 'd-1'], ['ada@example.test']], [$ses->sent[0]['set'], $ses->sent[0]['tags'], $ses->sent[0]['to']]);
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

    /** @return iterable<string, array{MockResponse, string, int}> */
    public static function failures(): iterable
    {
        yield 'a refusal' => [SesMailer::refused('TooManyRequestsException', 429), 'SES refused the email: TooManyRequestsException.', 429];
        yield 'a timeout' => [SesMailer::timedOut(), 'SES could not be reached.', 0];
    }

    #[Test]
    #[DataProvider('failures')]
    public function aFailureIsLoggedOnceWithItsCodeAndNoAddress(MockResponse $answer, string $line, int $status): void
    {
        $log = new TestHandler();

        try {
            new SesMailer([$answer], new Logger('app', [$log]))->send($this->email(MailStream::Notifications));
            self::fail('It was sent.');
        } catch (TransportException) {
            $errors = Vec\filter($log->getRecords(), static fn (LogRecord $record): bool => $record->level->isHigherThan(Level::Warning));
            self::assertSame([[$line, ['status' => $status]]], Vec\map($errors, static fn (LogRecord $record): array => [$record->message, $record->context]));
            self::assertStringNotContainsString('ada@example.test', new JsonFormatter()->formatBatch($log->getRecords()));
        }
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
    public function mailSesReceivedIsReadFromItsBucketInIreland(): void
    {
        $asked = '';
        $client = new MockHttpClient(static function (string $method, string $url) use (&$asked): MockResponse {
            $asked = $method . ' ' . $url;

            return new MockResponse("From: ada@example.test\r\n\r\nHello");
        });

        $raw = new SesInboundMail(new SesAccount(SesMailer::DSN), $client, 'mail-inbound')->read('0a1b2c');

        self::assertNotNull($raw);
        self::assertSame("From: ada@example.test\r\n\r\nHello", \stream_get_contents($raw));
        self::assertSame('GET https://mail-inbound.s3.eu-west-1.amazonaws.com/0a1b2c', $asked);
    }

    #[Test]
    public function mailThatCannotBeReadIsAskedForAgainLater(): void
    {
        $this->expectException(MailProviderUnavailable::class);

        new SesInboundMail(new SesAccount(SesMailer::DSN), new MockHttpClient(new MockResponse('', ['http_code' => 503])), 'mail-inbound')->read('0a1b2c');
    }

    #[Test]
    public function mailAlreadyDeletedIsNoLongerThereRatherThanAskedForAgain(): void
    {
        $asked = [];
        $gone = new MockResponse('<Error><Code>NoSuchKey</Code><Message>No.</Message></Error>', ['http_code' => 404]);

        self::assertNull($this->bucket($asked, $gone)->read('0a1b2c'));
    }

    #[Test]
    public function everyVersionReceivedBeforeTheMomentIsDeletedAndTheRestKept(): void
    {
        $asked = [];

        $deleted = $this->bucket($asked, self::versions())->deleteReceivedBefore(new DateTimeImmutable('2026-12-29T12:00:00Z'));

        self::assertSame(2, $deleted);
        self::assertSame([
            'GET https://mail-inbound.s3.eu-west-1.amazonaws.com/?versions=',
            'DELETE https://mail-inbound.s3.eu-west-1.amazonaws.com/old?versionId=v1',
            'DELETE https://mail-inbound.s3.eu-west-1.amazonaws.com/unversioned?versionId=null',
        ], $asked);
    }

    #[Test]
    public function aCopyThatCannotBeDeletedIsReportedOnceTheOthersAreTried(): void
    {
        $asked = [];
        $bucket = $this->bucket($asked, self::versions(), new MockResponse('', ['http_code' => 403]));

        try {
            $bucket->deleteReceivedBefore(new DateTimeImmutable('2026-12-29T12:00:00Z'));
            self::fail('Nothing was reported.');
        } catch (MailProviderUnavailable $failed) {
            self::assertSame('1 deleted, 1 could not be.', $failed->getMessage());
        }

        self::assertCount(3, $asked);
    }

    #[Test]
    public function whereNoMailIsReceivedThereIsNothingToDelete(): void
    {
        $client = new MockHttpClient(static fn (): MockResponse => self::fail('Nothing is asked.'));

        self::assertSame(0, new SesInboundMail(new SesAccount('smtp://mailpit:1025'), $client, '')->deleteReceivedBefore(new DateTimeImmutable()));
    }

    private static function versions(): MockResponse
    {
        return new MockResponse(<<<'XML'
            <?xml version="1.0" encoding="UTF-8"?>
            <ListVersionsResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">
              <Name>mail-inbound</Name><IsTruncated>false</IsTruncated>
              <Version><Key>new</Key><VersionId>v3</VersionId><IsLatest>true</IsLatest><LastModified>2026-12-29T12:00:00.000Z</LastModified></Version>
              <Version><Key>old</Key><VersionId>v1</VersionId><IsLatest>false</IsLatest><LastModified>2026-12-29T11:59:59.000Z</LastModified></Version>
              <Version><Key>unversioned</Key><VersionId>null</VersionId><IsLatest>true</IsLatest><LastModified>2026-12-20T08:00:00.000Z</LastModified></Version>
            </ListVersionsResult>
            XML);
    }

    /** @param list<string> $asked */
    private function bucket(array &$asked, MockResponse ...$answers): SesInboundMail
    {
        $client = new MockHttpClient(static function (string $method, string $url) use (&$asked, &$answers): MockResponse {
            $asked[] = $method . ' ' . $url;

            return \array_shift($answers) ?? new MockResponse('', ['http_code' => 204]);
        });

        return new SesInboundMail(new SesAccount(SesMailer::DSN), $client, 'mail-inbound');
    }

    private function ses(MockResponse ...$answers): SesMailer
    {
        return new SesMailer(Vec\values($answers));
    }

    private function email(MailStream $stream): Email
    {
        $email = new Email()->from('no-reply@mail.soirely.com')->to('ada@example.test')->subject('Hello')->text('Hello');
        $email->getHeaders()->addTextHeader(MailStream::HEADER, $stream->value);
        $email->getHeaders()->add(new MetadataHeader('delivery', 'd-1'));

        return $email;
    }
}
