<?php

declare(strict_types=1);

namespace App\Integrations\Sentry;

use Psl\Regex;

/** One kind is one Sentry issue and one alert (sc-86645); deploy/backup/lib.sh applies the same rules. */
final readonly class LineKind
{
    /** @var array<non-empty-string, string> */
    private const array RULES = [
        '/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i' => '<id>',
        '/\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?/' => '<time>',
        '/\b\d{4}-\d{2}-\d{2}\b/' => '<date>',
        '/\b\d{1,2}:\d{2}(:\d{2})?\b/' => '<time>',
        '/\b(?=[A-Za-z_]*\d)[A-Za-z0-9_]{12,}\b/' => '<id>',
        '/\d+([.,]\d+)*/' => '<n>',
    ];

    public static function of(string $message): string
    {
        foreach (self::RULES as $pattern => $placeholder) {
            $message = Regex\replace($message, $pattern, $placeholder);
        }

        return $message;
    }
}
