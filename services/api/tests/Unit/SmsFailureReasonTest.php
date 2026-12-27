<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Enum\SmsFailureReason;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class SmsFailureReasonTest extends TestCase
{
    /** @return iterable<string, array{?string, SmsFailureReason}> */
    public static function codes(): iterable
    {
        yield '30005' => ['30005', SmsFailureReason::NumberNotInUse];
        yield '30006' => ['30006', SmsFailureReason::NumberCannotReceiveTexts];
        yield '30003' => ['30003', SmsFailureReason::PhoneOff];
        yield '30007' => ['30007', SmsFailureReason::BlockedByNetwork];
        yield '30008' => ['30008', SmsFailureReason::NoReasonGiven];
        yield 'a code with no words' => ['99999', SmsFailureReason::NoReasonGiven];
        yield 'no code' => [null, SmsFailureReason::NoReasonGiven];
    }

    #[Test]
    #[DataProvider('codes')]
    public function aCodeHasItsPlainWords(?string $code, SmsFailureReason $reason): void
    {
        self::assertSame($reason, SmsFailureReason::fromCode($code));
    }
}
