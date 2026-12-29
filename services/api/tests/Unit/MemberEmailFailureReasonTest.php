<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Messaging\MemberNotices\MemberEmailFailureReason;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;
use Symfony\Component\Mailer\Bridge\Postmark\Transport\PostmarkApiTransport;
use Symfony\Component\Mailer\Exception\TransportException;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;
use Symfony\Component\Mime\Email;
use Throwable;

final class MemberEmailFailureReasonTest extends TestCase
{
    /** @return iterable<string, array{Throwable, string}> */
    public static function failures(): iterable
    {
        yield 'an SMTP refusal' => [new TransportException('550 no such user: ada@example.test', 550), 'provider 550'];
        yield 'an unlisted code' => [new TransportException('599 ada@example.test', 599), 'delivery failed'];
        yield 'a dropped connection' => [new TransportException('Connection to "mail.example.test" timed out.'), 'delivery failed'];
        yield 'anything else' => [new RuntimeException('ada@example.test'), 'delivery failed'];
    }

    #[Test]
    #[DataProvider('failures')]
    public function onlyAListedCodeIsKept(Throwable $failure, string $kept): void
    {
        self::assertSame($kept, MemberEmailFailureReason::of($failure));
    }

    /** @return iterable<string, array{MockResponse, string}> */
    public static function answers(): iterable
    {
        yield 'a recognised code' => [new MockResponse('{"ErrorCode":406,"Message":"Found inactive addresses: ada@example.test."}', ['http_code' => 422]), 'provider 406'];
        yield 'an unknown code' => [new MockResponse('{"ErrorCode":99999,"Message":"ada@example.test"}', ['http_code' => 422]), 'delivery failed'];
        yield 'a code that is text' => [new MockResponse('{"ErrorCode":"ada@example.test","Message":"no"}', ['http_code' => 422]), 'delivery failed'];
        yield 'no code' => [new MockResponse('{"Message":"ada@example.test"}', ['http_code' => 422]), 'delivery failed'];
        yield 'no JSON' => [new MockResponse('ada@example.test', ['http_code' => 502]), 'delivery failed'];
        yield 'no answer' => [new MockResponse('', ['error' => 'ada@example.test']), 'delivery failed'];
    }

    #[Test]
    #[DataProvider('answers')]
    public function postmarksCodeIsReadFromItsAnswer(MockResponse $answer, string $kept): void
    {
        $transport = new PostmarkApiTransport('token', new MockHttpClient($answer));

        try {
            $transport->send(new Email()->from('notices@soirely.test')->to('ada@example.test')->subject('Due')->text('Due'));
        } catch (TransportExceptionInterface $refused) {
            self::assertSame($kept, MemberEmailFailureReason::of($refused));

            return;
        }

        self::fail('Postmark refused nothing.');
    }
}
