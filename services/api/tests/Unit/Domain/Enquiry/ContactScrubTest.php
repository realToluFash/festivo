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
        yield 'bracketed area code' => ['Office (020) 7946 0958', 'Office [phone]'];
        yield 'above a date' => ["0803 123 4567\n19.06.2027", "[phone]\n19.06.2027"];
        yield 'wrapped over two lines' => ["Call 0803 123\n4567", 'Call [phone]'];
        yield 'after a dashed date and a slash' => ['19-06-2027 / 0803 123 4567', '19-06-2027 / [phone]'];
        yield 'slashed once' => ['Call 0803/1234567', 'Call [phone]'];
        yield 'slashed twice' => ['Call 0803/123/4567', 'Call [phone]'];
        yield 'slashed with spaces' => ['Call 0803 / 1234567', 'Call [phone]'];
        yield 'slashed from Nigeria' => ['+234 803/123/4567', '[phone]'];
        yield 'slashed from the UK' => ['+44 7700/900123', '[phone]'];
        yield 'slashed local' => ['Call 123/4567', 'Call [phone]'];
        yield 'local grouped by a space' => ['Call 123 4567', 'Call [phone]'];
        yield 'month first' => ['On 06/19/2027', 'On [phone]'];
        yield 'month first, spaced' => ['On 06 19 2027', 'On [phone]'];
        yield 'before a slashed date' => ['Kemi 0803 123 4567 / 19/06/2027', 'Kemi [phone] / 19/06/2027'];
        yield 'after a slashed date' => ['19/06/2027 0803/123/4567', '[phone]'];
        yield 'a slashed day and month, then a local number' => ['08/03 123 4567', '[phone]'];
        yield 'a dotted date run on into a number' => ['08.03.1234 567', '[phone]'];
        yield 'a dashed year-first date run on into a number' => ['0805-12-12 345', '[phone]'];
        yield 'a dotted time run on into a number' => ['01.23 456', '[phone]'];
        yield 'a dotted short date run on into a number' => ['07.12.34 5678', '[phone]'];
        yield 'a slashed number grouped as a year-first date' => ['0803/12/12 345', '[phone]'];
        yield 'slashed beside an email' => ['0803/1234567/ada@example.com', '[phone]/[email]'];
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
        yield 'a date in brackets' => ['Moved to the weekend (19.06.2027).'];
        yield 'a span of times in brackets' => ['Reception (18.00 - 23.00) at the hall'];
        yield 'a span of days in brackets' => ['(19-21.06.2027)'];
        yield 'an ISO date in brackets' => ['(2027-06-19)'];
        yield 'a date above a guest count' => ["New date 19.06.2027\n150 guests now"];
        yield 'a span of times above a guest count' => ["18.00 - 23.00\n150 guests"];
        yield 'a date below a guest count' => ["Guests: 150\n19.06.2027"];
        yield 'two dashed dates, slashed' => ['19-06-2027 / 20-06-2027, she will confirm'];
        yield 'a date above a date' => ["19.06.2027\n26.06.2027"];
        yield 'a half and a half' => ['Split it 50/50'];
        yield 'two guest counts' => ['Expect 120/150 guests'];
        yield 'a slashed day and month' => ['Moved on 19/06'];
        yield 'a slashed date' => ['19/06/2027'];
        yield 'a slashed date, short year' => ['19/06/27'];
        yield 'a slashed date, year first' => ['2027/06/19'];
        yield 'a span of slashed dates' => ['19/06/2027 - 21/06/2027'];
        yield 'a span of slashed days and a month' => ['19/06 - 21/06/2027'];
        yield 'a span of days, slashed' => ['19-21/06/2027'];
        yield 'a slashed date and time' => ['19/06/2027 18:00'];
        yield 'a slashed date and a span of times' => ['19/06/2027, 18.00 - 23.00'];
        yield 'a span of slashed days and months' => ['They stay 19/06 - 21/06, then leave'];
        yield 'a span of slashed days and months, unspaced' => ['19/06-21/06'];
        yield 'a slashed day and month and a time' => ['19/06 18.00'];
        yield 'two slashed days and months, slashed' => ['19/06 / 20/06'];
        yield 'a slashed day and month above another' => ["19/06\n21/06"];
        yield 'two times, slashed' => ['Doors 18.00/19.00'];
        yield 'two times, slashed, short hours' => ['Setup 10.30/16.30'];
        yield 'a slashed day and month and two times, slashed' => ['19/06 18.00/19.00'];
        yield 'a slashed date and two times, slashed' => ['19/06/2027 18.00/19.00'];
        yield 'a slashed date and two times, slashed, with colons' => ['19/06/2027 18:00/23:00'];
        yield 'a slashed day and month and a guest count' => ['Moved to 19/06 150 guests'];
        yield 'a slashed date and a guest count' => ['19/06/2027 150 guests'];
        yield 'a slashed day and month and a four-digit guest count' => ['19/06 1500 guests'];
        yield 'a slashed date in the last century' => ['19/06/1999'];
        yield 'a dashed date' => ['12-06-2027'];
        yield 'a dotted date, short year' => ['12.06.27'];
    }

    #[Test]
    public function twoNumbersOnlyASlashApartBothGo(): void
    {
        $sent = ContactScrub::text('0803 123 4567 / 0805 765 4321');

        self::assertStringNotContainsString('0803', $sent);
        self::assertStringNotContainsString('0805', $sent);
        self::assertMatchesRegularExpression('/^\[phone\](?: \/ \[phone\])?$/', $sent);
    }

    #[Test]
    #[DataProvider('whens')]
    public function aDateATimeOrASpanOfEitherGoesAsWritten(string $note): void
    {
        self::assertSame($note, ContactScrub::text($note));
    }
}
