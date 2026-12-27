<?php

declare(strict_types=1);

namespace App\Domain\User\AccountDeletion;

use App\Locale\SupportedLocales;
use DateTimeImmutable;
use IntlDateFormatter;
use IntlDatePatternGenerator;

/** A day a person may file away, so with its year and no weekday: "23 January 2027", or "23 Jan 2027" in a text. */
final class DeletionDay
{
    public static function written(DateTimeImmutable $day, string $locale, bool $short = false): string
    {
        $dates = SupportedLocales::dates($locale);
        $pattern = new IntlDatePatternGenerator($dates)->getBestPattern($short ? 'yMMMd' : 'yMMMMd') ?: ($short ? 'd MMM y' : 'd MMMM y');
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $day->getTimezone()->getName(), null, $pattern);

        return $formatter?->format($day) ?: $day->format('Y-m-d');
    }
}
