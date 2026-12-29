<?php

declare(strict_types=1);

namespace App\Domain\Messaging\WhatsApp;

use Psl\Regex;
use Psl\Str;

/** Meta refuses a template parameter that holds a new line, a tab or more than four spaces in a row (sc-110578): each run of them becomes one space. */
final class WhatsAppParameter
{
    public static function of(string $value): string
    {
        return Str\trim(Regex\replace($value, '/\s+/u', ' '));
    }
}
