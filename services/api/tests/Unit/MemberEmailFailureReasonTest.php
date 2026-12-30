<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\Messaging\MemberNotices\MemberEmailFailureReason;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use Symfony\Component\Mailer\Exception\TransportException;
use Throwable;

final class MemberEmailFailureReasonTest extends TestCase
{
    /** @return iterable<string, array{Throwable, string}> */
    public static function failures(): iterable
    {
        yield 'an SMTP refusal' => [new TransportException('550 no such user: ada@example.test', 550), 'provider 550'];
        yield 'an SES refusal' => [new TransportException('SES refused the email: MessageRejected.', 400), 'provider 400'];
        yield 'a code only Postmark gave' => [new TransportException('406 ada@example.test', 406), 'delivery failed'];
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
}
