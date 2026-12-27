<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Locale\SupportedLocales;
use DateTimeImmutable;
use IntlDateFormatter;
use IntlDatePatternGenerator;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A send's weekday, month, day and 24-hour time in the event's zone, by CLDR in the reader's language, with no zone word (sc-163882). */
final readonly class SendDate
{
    public function __construct(
        private TranslatorInterface $translator,
    ) {
    }

    public function words(DateTimeImmutable $at, string $timeZone, string $locale): string
    {
        return $this->translator->trans('credits_warning.when', [
            'day' => self::formatted($at, $timeZone, $locale, 'EEEEMMMd', 'EEEE d MMM'),
            'time' => self::formatted($at, $timeZone, $locale, 'HHmm', 'HH:mm'),
        ], 'messages', $locale);
    }

    private static function formatted(DateTimeImmutable $at, string $timeZone, string $locale, string $skeleton, string $fallback): string
    {
        $dates = SupportedLocales::dates($locale);
        $pattern = new IntlDatePatternGenerator($dates)->getBestPattern($skeleton);
        $formatter = IntlDateFormatter::create($dates, IntlDateFormatter::NONE, IntlDateFormatter::NONE, $timeZone, null, false === $pattern ? $fallback : $pattern);

        return $formatter?->format($at) ?: $at->format('Y-m-d H:i');
    }
}
