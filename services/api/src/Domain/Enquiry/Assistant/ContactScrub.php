<?php

declare(strict_types=1);

namespace App\Domain\Enquiry\Assistant;

use Psl\Regex;
use Psl\Str;

/** A note's phone numbers and email addresses replaced before it leaves Soirely (sc-31233): the model never needs a way to reach the client. */
final class ContactScrub
{
    public const string PHONE = '[phone]';
    public const string EMAIL = '[email]';

    private const string EMAILS = '/[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}\-]+(?:\.[\p{L}\p{N}\-]+)+/u';

    private const string TIME = '(?:[01]?\d|2[0-4])[.:][0-5]\d';

    private const string DAY = '(?:0?[1-9]|[12]\d|3[01])';

    private const string MONTH = '(?:0?[1-9]|1[0-2])';

    public static function text(string $text): string
    {
        $text = Regex\replace($text, self::EMAILS, self::EMAIL);

        return Regex\replace_with(
            $text,
            '/(?<when>' . self::when() . ')|' . self::numbers() . '/u',
            static fn (array $match): string => ($match['when'] ?? '') === '' && self::isPhone($match[0]) ? self::PHONE : $match[0],
        );
    }

    /** Ten digits or more, or seven or more dialled with + or a trunk 0, or grouped by a space, a dash or a slash as a local number is. */
    private static function isPhone(string $candidate): bool
    {
        $digits = Str\length(Regex\replace($candidate, '/\D/', ''));
        $dialled = Str\starts_with($candidate, '+') || Str\starts_with($candidate, '0') || Str\starts_with($candidate, '(');
        $grouped = Regex\matches(Str\trim($candidate), '/\d[\s\-\/]+\d/');

        return $digits >= 10 || (($dialled || $grouped) && $digits >= 7);
    }

    /** A run of digits stops at a line, or a spaced slash, that starts with a date or a time, so a number beside one does not take it along. */
    private static function numbers(): string
    {
        return '(?<![\p{L}\p{N}])\+?[\d(](?:(?!(?:\R|\h+\/\h+)' . self::when() . ')[\d\s().\-\/]){4,}\d(?![\p{L}\p{N}])';
    }

    /** Starts and Ends are proposed from these, so a date, a time or a span of either is sent as written; one run on into further digits may be a number someone calls, and is not. */
    private static function when(): string
    {
        $date = '(?:' . self::DAY . '[.\/\-]' . self::MONTH . '[.\/\-](?:\d{4}|\d{2})|\d{4}-' . self::MONTH . '-' . self::DAY . '|(?:19|20)\d{2}\/' . self::MONTH . '\/' . self::DAY . '|' . self::DAY . '\/' . self::MONTH . ')';
        $time = self::TIME . '(?:\/' . self::TIME . ')?';
        $point = '(?:' . $date . '(?:,?\s+' . $time . ')?|' . $time . ')';
        $span = '(?:' . self::DAY . '(?:[.\/]' . self::MONTH . ')?\s*[\-–]\s*' . $date . '|' . $point . '(?:\s*[\-–]\s*' . $point . ')?)';

        return '(?<![\p{L}\p{N}+(.\-\/])\(?(?<!\d\h)' . $span . '(?![\p{L}\p{N}]|(?!(?<=\/\d|\/\d{2}|\/20\d{2})\h+\d{1,4}(?![\d\h.\-\/]*\d))(?!\h+\/\h)[\h.\-\/]+\d)';
    }
}
