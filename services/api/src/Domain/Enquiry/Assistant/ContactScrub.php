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

    private const string NUMBERS = '/(?<![\p{L}\p{N}])\+?[\d(][\d\s().\-]{4,}\d(?![\p{L}\p{N}])/u';

    /** A day or a span of days is not a number anyone calls. */
    private const string DAYS = '/^\d{1,4}[.\/\-]\d{1,2}[.\/\-]\d{1,4}$/';

    public static function text(string $text): string
    {
        $text = Regex\replace($text, self::EMAILS, self::EMAIL);

        return Regex\replace_with($text, self::NUMBERS, static fn (array $match): string => self::isPhone($match[0]) ? self::PHONE : $match[0]);
    }

    /** Ten digits or more, or seven or more dialled with + or a trunk 0, or grouped by a space or a dash as a local number is. */
    private static function isPhone(string $candidate): bool
    {
        if (Regex\matches(Str\trim($candidate), self::DAYS)) {
            return false;
        }

        $digits = Str\length(Regex\replace($candidate, '/\D/', ''));
        $dialled = Str\starts_with($candidate, '+') || Str\starts_with($candidate, '0') || Str\starts_with($candidate, '(');
        $grouped = Regex\matches(Str\trim($candidate), '/\d[\s\-]+\d/');

        return $digits >= 10 || (($dialled || $grouped) && $digits >= 7);
    }
}
