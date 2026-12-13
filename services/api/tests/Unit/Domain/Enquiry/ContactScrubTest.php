<?php

declare(strict_types=1);

namespace App\Tests\Unit\Domain\Enquiry;

use App\Domain\Enquiry\Assistant\ContactScrub;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

final class ContactScrubTest extends TestCase
{
    /** @return iterable<string, array{string, string}> */
    public static function phones(): iterable
    {
        yield 'grouped local' => ['Call her on 0803 123 4567.', 'Call her on [phone].'];
        yield 'dialled from abroad' => ['Ring +44 7700 900123 tonight', 'Ring [phone] tonight'];
        yield 'written whole' => ['Mobile 07700900123', 'Mobile [phone]'];
        yield 'after a date' => ['From 19.06.2027 0803 123 4567', 'From [phone]'];
        yield 'after a time' => ['At 18.00 0803 123 4567', 'At [phone]'];
        yield 'after a date and a comma' => ['On 19.06.2027, call 0803 123 4567', 'On 19.06.2027, call [phone]'];
        yield 'dotted' => ['Office 0803.123.4567', 'Office [phone]'];
        yield 'email' => ['Write to ada@example.com', 'Write to [email]'];
    }

    #[Test]
    #[DataProvider('phones')]
    public function aPhoneNumberNeverGoes(string $note, string $sent): void
    {
        self::assertSame($sent, ContactScrub::text($note));
    }

    /** @return iterable<string, array{string}> */
    public static function whens(): iterable
    {
        yield 'a span of times' => ['The reception moves to 18.00 - 23.00.'];
        yield 'a span of times, unspaced' => ['Setup 10.30-16.30 on the day'];
        yield 'a span of dates' => ['Guests stay 19.06.2027 - 21.06.2027'];
        yield 'a span of days' => ['Guests stay 19-21.06.2027'];
        yield 'a date' => ['The deposit is 2027-02-01.'];
        yield 'a date and time' => ['Moved to 19/06/2027 14:00, she says'];
    }

    #[Test]
    #[DataProvider('whens')]
    public function aDateATimeOrASpanOfEitherGoesAsWritten(string $note): void
    {
        self::assertSame($note, ContactScrub::text($note));
    }
}
