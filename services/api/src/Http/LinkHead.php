<?php

declare(strict_types=1);

namespace App\Http;

use Psl\Html;
use Psl\Str;

/** The head index.html is served with: every link card that opens nothing answers it byte for byte, so it never tells whether the link was real (sc-89272). */
final readonly class LinkHead
{
    public const string NOTHING = '<title>Soirely</title>';

    /** Escapes the content itself, so no card passes it in escaped twice or not at all. */
    public static function meta(string $property, string $content): string
    {
        return Str\format('<meta property="%s" content="%s">', $property, Html\encode_special_characters($content));
    }
}
