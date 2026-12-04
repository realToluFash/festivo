<?php

declare(strict_types=1);

namespace App\Locale;

use IntlDatePatternGenerator;
use Psl\Regex;
use Psl\Str;

/** «01:00», never «1:00», in every locale (sc-39238): es asks CLDR for `H`, en-US for `h … a`. */
final class TwoDigitHour
{
    /** CLDR's best pattern for the skeleton in the locale, its hour held to `HH`. */
    public static function best(string $dates, string $skeleton, string $fallback): string
    {
        return self::pattern(new IntlDatePatternGenerator($dates)->getBestPattern($skeleton) ?: $fallback);
    }

    /** The pattern with its hour field as `HH` and no day period. Quoted text is left alone. */
    public static function pattern(string $pattern): string
    {
        return Str\trim(Regex\replace_with(
            $pattern,
            '/\'[^\']*\'|[hHkK]+|[\s\x{00A0}\x{202F}]*a+/u',
            static fn (array $found): string => match (true) {
                Str\starts_with($found[0], "'") => $found[0],
                Regex\matches($found[0], '/^[hHkK]+$/') => 'HH',
                default => '',
            },
        ));
    }
}
