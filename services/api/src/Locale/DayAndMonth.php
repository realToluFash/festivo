<?php

declare(strict_types=1);

namespace App\Locale;

use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use Locale;
use Psl\Regex;

/** A day as its day and long month in a time zone, with no weekday and no time (CLDR's day-month skeleton): "1 December", "1 de diciembre", "1er décembre". */
final class DayAndMonth
{
    /** @param ?DateTimeImmutable $today the year is added when the day falls in another year than this one */
    public static function words(DateTimeImmutable $at, string $timezone, string $locale, ?DateTimeImmutable $today = null): string
    {
        $zone = new DateTimeZone($timezone);
        $local = $at->setTimezone($zone);
        $skeleton = null !== $today && $today->setTimezone($zone)->format('Y') !== $local->format('Y') ? 'dMMMMy' : 'dMMMM';
        $dates = SupportedLocales::dates($locale);
        $pattern = new IntlDatePatternGenerator($dates)->getBestPattern($skeleton);
        $pattern = false === $pattern ? 'd MMMM' : $pattern;
        if ('fr' === Locale::getPrimaryLanguage($dates) && '1' === $local->format('j')) {
            $pattern = Regex\replace($pattern, '/(?<![A-Za-z\'])d(?![A-Za-z])/', "'1er'");
        }

        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $timezone, null, $pattern);

        return $formatter?->format($at) ?: $local->format('Y-m-d');
    }
}
