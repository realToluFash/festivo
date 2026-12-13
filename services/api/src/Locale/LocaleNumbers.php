<?php

declare(strict_types=1);

namespace App\Locale;

use MessageFormatter;
use NumberFormatter;
use Psl\Math;
use Psl\Str;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A number in the reader's locale (CLDR) for a message to quote, never written into a translation: en 2,000, fr 2 000, es and pt 2000, as the clients write it (sc-92, sc-3917). */
final readonly class LocaleNumbers
{
    /** @var non-empty-list<array{string, int}> decimal, largest first */
    private const array UNITS = [['terabyte', 1_000_000_000_000], ['gigabyte', 1_000_000_000], ['megabyte', 1_000_000]];

    public function __construct(
        private TranslatorInterface $translator,
    ) {
    }

    /** @param non-negative-int $digits A skeleton, as NumberFormatter drops CLDR's minimum grouping digits and writes es 2.000. */
    public function decimal(int|float $number, int $digits = 0, ?string $locale = null): string
    {
        $precision = 0 === $digits ? 'precision-integer' : '.' . Str\repeat('0', $digits);

        return (string) MessageFormatter::formatMessage(SupportedLocales::plurals($locale ?? $this->translator->getLocale()), '{0,number,::' . $precision . '}', [$number]);
    }

    /** Bytes in the largest of MB, GB and TB in which it is at least 1 (MB below 1 MB), at most one decimal, rounded down, as Plan & billing writes them: a size never reads as the included amount before it is reached. */
    public function size(int $bytes, ?string $locale = null): string
    {
        $locale ??= $this->translator->getLocale();
        [$unit, $per] = self::UNITS[2];

        foreach (self::UNITS as [$candidate, $candidatePer]) {
            if ($bytes >= $candidatePer) {
                [$unit, $per] = [$candidate, $candidatePer];

                break;
            }
        }

        $formatter = new NumberFormatter(SupportedLocales::dates($locale), NumberFormatter::DECIMAL);
        $formatter->setAttribute(NumberFormatter::MAX_FRACTION_DIGITS, 1);
        $number = $formatter->format(Math\div($bytes * 10, $per) / 10);

        return $this->translator->trans('usage.size.' . $unit, ['size' => false === $number ? '' : $number], 'messages', $locale);
    }
}
