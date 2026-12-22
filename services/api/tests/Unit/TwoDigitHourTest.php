<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Domain\RunOfShow\ScheduleRules;
use App\Domain\Staff\ShiftNotice\ShiftNoticeWording;
use App\Entity\Event;
use App\Entity\Organisation;
use App\Enum\EventType;
use App\Http\Exception\ApiException;
use App\Locale\TwoDigitHour;
use DateTimeImmutable;
use DateTimeZone;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Translation\Translator;

final class TwoDigitHourTest extends TestCase
{
    /** @return iterable<string, array{string, string, string}> */
    public static function spans(): iterable
    {
        yield 'es, ending at one' => ['es', '01:00', 'domingo, 01:00'];
        yield 'es, ending at half past midnight' => ['es', '00:30', 'domingo, 00:30'];
        yield 'en, ending at one' => ['en', '01:00', 'Sunday 01:00'];
        yield 'en, ending at half past midnight' => ['en', '00:30', 'Sunday 00:30'];
        yield 'fr, ending at one' => ['fr', '01:00', 'dimanche 01:00'];
        yield 'fr, ending at half past midnight' => ['fr', '00:30', 'dimanche 00:30'];
        yield 'pt, ending at one' => ['pt', '01:00', 'domingo, 01:00'];
        yield 'pt, ending at half past midnight' => ['pt', '00:30', 'domingo, 00:30'];
    }

    #[Test]
    #[DataProvider('spans')]
    public function aShiftEndingAfterMidnightIsWrittenWithATwoDigitHour(string $locale, string $endsAt, string $expected): void
    {
        $wording = new ShiftNoticeWording(new Translator($locale));
        $span = $wording->span(self::event('2027-06-12T18:00'), self::wall('2027-06-12T23:00'), self::wall('2027-06-13T' . $endsAt), $locale);

        self::assertSame($expected, $span['end']);
    }

    /** @return iterable<string, array{string, string}> */
    public static function times(): iterable
    {
        foreach (['es', 'en', 'fr', 'pt'] as $locale) {
            foreach (['01:00', '00:30', '09:00'] as $time) {
                yield $locale . ', ' . $time => [$locale, $time];
            }
        }
    }

    #[Test]
    #[DataProvider('times')]
    public function aTimeOnItsOwnIsWrittenWithATwoDigitHour(string $locale, string $time): void
    {
        $wording = new ShiftNoticeWording(new Translator($locale));

        self::assertSame($time, $wording->time(self::wall('2027-06-13T' . $time), $locale));
    }

    /** @return iterable<string, array{string, string, string}> */
    public static function refusals(): iterable
    {
        yield 'es, earliest at one' => ['es', '13:00', 'sáb, 12 jun, 01:00'];
        yield 'es, earliest at half past midnight' => ['es', '12:30', 'sáb, 12 jun, 00:30'];
        yield 'en, earliest at one' => ['en', '13:00', 'Sat 12 Jun, 01:00'];
        yield 'en, earliest at half past midnight' => ['en', '12:30', 'Sat 12 Jun, 00:30'];
        yield 'fr, earliest at one' => ['fr', '13:00', 'sam. 12 juin, 01:00'];
        yield 'fr, earliest at half past midnight' => ['fr', '12:30', 'sam. 12 juin, 00:30'];
        yield 'pt, earliest at one' => ['pt', '13:00', 'sáb., 12 de jun., 01:00'];
        yield 'pt, earliest at half past midnight' => ['pt', '12:30', 'sáb., 12 de jun., 00:30'];
    }

    #[Test]
    #[DataProvider('refusals')]
    public function theRunOfShowRefusalWritesItsEarliestWithATwoDigitHour(string $locale, string $eventStart, string $expected): void
    {
        $rules = new ScheduleRules(new Translator($locale));

        try {
            $rules->details(self::event('2027-06-12T' . $eventStart), ['title' => 'Doors', 'startsAt' => '2027-06-11T20:00']);
            self::fail('A start before set-up is refused.');
        } catch (ApiException $refused) {
            self::assertSame($expected, $refused->violations[0]['parameters']['{earliest}'] ?? null);
        }
    }

    /** @return iterable<string, array{string, string}> */
    public static function patterns(): iterable
    {
        yield 'a single H' => ['EEEE, H:mm', 'EEEE, HH:mm'];
        yield 'a 12-hour clock with its day period' => ['h:mm a', 'HH:mm'];
        yield 'a narrow space before the day period' => ["h:mm\u{202F}a", 'HH:mm'];
        yield 'a 1 to 24 hour' => ['kk:mm', 'HH:mm'];
        yield 'quoted text kept' => ["d 'de' MMMM 'de' y, H:mm", "d 'de' MMMM 'de' y, HH:mm"];
        yield 'a separator kept' => ["H 'h' mm", "HH 'h' mm"];
    }

    #[Test]
    #[DataProvider('patterns')]
    public function onlyTheHourFieldChanges(string $pattern, string $expected): void
    {
        self::assertSame($expected, TwoDigitHour::pattern($pattern));
    }

    private static function wall(string $typed): DateTimeImmutable
    {
        return new DateTimeImmutable($typed, new DateTimeZone('UTC'));
    }

    private static function event(string $startsAt): Event
    {
        $organisation = new Organisation('Bloom Events', 'GB', 'GBP', 'Europe/London', 'hello@bloom.events', 'en');
        $london = new DateTimeZone('Europe/London');

        return new Event($organisation, 'Summer wedding', EventType::Wedding, new DateTimeImmutable($startsAt, $london), new DateTimeImmutable('2027-06-13T02:00', $london), 'GBP');
    }
}
