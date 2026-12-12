<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Mail;

use Psl\Str;

/** What every HTML email Soirely sends shares with the invitation's (sc-3971): a font every mail app has, and the guard after the inbox preview. */
final class EmailLayout
{
    public const string FONT = 'Arial, Helvetica, sans-serif';

    /** Characters that keep a mail app from running the email's first words on after the preview text. */
    public static function runOnGuard(): string
    {
        return Str\repeat('&#847;&zwnj;&nbsp;', 40);
    }
}
