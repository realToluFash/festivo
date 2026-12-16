<?php

declare(strict_types=1);

namespace App\Http;

/** The head index.html is served with: every link card that opens nothing answers it byte for byte, so it never tells whether the link was real (sc-89272). */
final readonly class LinkHead
{
    public const string NOTHING = '<title>Soirely</title>';
}
