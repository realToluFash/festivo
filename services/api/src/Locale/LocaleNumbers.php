<?php

declare(strict_types=1);

namespace App\Locale;

use MessageFormatter;
use NumberFormatter;
use Psl\Iter;
use Psl\Math;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Symfony\Contracts\Translation\TranslatorInterface;

/** A number in the reader's locale (CLDR) for a message to quote, never written into a translation: en 2,000, fr 2 000, es and pt 2000, as the clients write it (sc-92, sc-3917). */
final readonly class LocaleNumbers
{
    /** @var non-empty-list<array{string, int}> decimal, largest first */
    private const array UNITS = [['terabyte', 1_000_000_000_000], ['gigabyte', 1_000_000_000], ['megabyte', 1_000_000]];

    /** CLDR `group` for each interface language; any other language reads as English. */
    private const array GROUPS = ['en' => ',', 'es' => '.', 'pt' => '.', 'fr' => ' '];

    private const array SPACES = [' ', "\u{A0}", "\u{202F}"];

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

    /** sc-169217: a whole number of at most 15 digits as the console writes one, in the language's grouping or with spaces, one separator throughout and only between groups of three, as the web's readWhole reads it. */
    public static function whole(string $typed, string $locale): ?int
    {
        $text = Str\trim($typed, " \t\n\r\0\x0B\x0C\u{A0}\u{202F}\u{FEFF}");
        $separators = [self::GROUPS[Str\slice($locale, 0, 2)] ?? ',', ...self::SPACES];
        $separator = Iter\search($separators, static fn (string $one): bool => Str\contains($text, $one));
        $shape = null === $separator ? '/^\d+$/D' : '/^\d{1,3}(?:' . \preg_quote($separator, '/') . '\d{3})+$/uD';

        if (!Regex\matches($text, $shape)) {
            return null;
        }

        $digits = null === $separator ? $text : Str\replace($text, $separator, '');

        return Str\length($digits) <= 15 ? Type\int()->coerce($digits) : null;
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
