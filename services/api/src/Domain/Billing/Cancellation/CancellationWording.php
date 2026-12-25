<?php

declare(strict_types=1);

namespace App\Domain\Billing\Cancellation;

use App\Domain\User\TimeZone\TimeZoneList;
use App\Locale\Money;
use App\Locale\SupportedLocales;
use DateTimeImmutable;
use DateTimeZone;
use IntlDateFormatter;
use IntlDatePatternGenerator;

/** Days and times inside a refusal in the reader's region, amounts in their language, as the page writes both. */
final readonly class CancellationWording
{
    public function __construct(
        private string $locale,
    ) {
    }

    public function day(string $day): string
    {
        return $this->formatted($day, 'yMMMd');
    }

    public function at(string $instant): string
    {
        return $this->formatted($instant, 'yMMMd') . ', ' . new DateTimeImmutable($instant)->setTimezone(new DateTimeZone('UTC'))->format('H:i') . ' UTC';
    }

    public function city(string $zone): string
    {
        return TimeZoneList::cityIn($zone, SupportedLocales::narrow($this->locale));
    }

    public function money(int $minor, string $currency): string
    {
        return Money::inLocale($minor, $currency, $this->locale);
    }

    private function formatted(string $at, string $skeleton): string
    {
        $dates = SupportedLocales::dates($this->locale);
        $utc = new DateTimeZone('UTC');
        $moment = new DateTimeImmutable($at, $utc);
        $pattern = new IntlDatePatternGenerator($dates)->getBestPattern($skeleton) ?: 'd MMM y';

        return IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $utc, null, $pattern)?->format($moment) ?: $moment->format('Y-m-d');
    }
}
