<?php

declare(strict_types=1);

namespace App\Tests\Unit;

use App\Locale\DayAndMonth;
use DateTimeImmutable;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\Test;
use PHPUnit\Framework\TestCase;

/** The day drafts come back, as Questions only says it: day and month in the locale's own order, no weekday or time, the year only in another year (sc-3982, sc-3989). */
final class DayAndMonthTest extends TestCase
{
    /** @return iterable<string, array{string, string}> */
    public static function locales(): iterable
    {
        yield 'en' => ['en', '1 December'];
        yield 'es' => ['es', '1 de diciembre'];
        yield 'fr' => ['fr', '1er décembre'];
        yield 'pt' => ['pt', '1 de dezembro'];
    }

    #[Test]
    #[DataProvider('locales')]
    public function theDayAndMonthAreInTheLocalesOwnWords(string $locale, string $words): void
    {
        self::assertSame($words, DayAndMonth::words(new DateTimeImmutable('2026-12-01T12:00:00+00:00'), 'UTC', $locale, new DateTimeImmutable('2026-11-24T10:00:00+00:00')));
    }

    #[Test]
    public function theDayIsTheOneInTheTimeZoneGiven(): void
    {
        self::assertSame('30 November', DayAndMonth::words(new DateTimeImmutable('2026-12-01T05:00:00+00:00'), 'America/Los_Angeles', 'en'));
    }

    #[Test]
    public function theYearIsAddedOnlyWhenTheDayFallsInAnotherYear(): void
    {
        self::assertSame('1 January 2027', DayAndMonth::words(new DateTimeImmutable('2027-01-01T12:00:00+00:00'), 'UTC', 'en', new DateTimeImmutable('2026-12-10T10:00:00+00:00')));
        self::assertSame('2 January', DayAndMonth::words(new DateTimeImmutable('2027-01-02T12:00:00+00:00'), 'UTC', 'en', new DateTimeImmutable('2027-01-01T10:00:00+00:00')));
    }
}
