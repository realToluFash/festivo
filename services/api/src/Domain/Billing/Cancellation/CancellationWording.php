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
use MessageFormatter;

/** Days, times and amounts inside a refusal, as the reader's language writes them. */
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
        return (string) MessageFormatter::formatMessage(SupportedLocales::dates($this->locale), '{0,number,::currency/' . $currency . ' precision-currency-standard}', [$minor / 10 ** Money::minorDigits($currency)]);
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
