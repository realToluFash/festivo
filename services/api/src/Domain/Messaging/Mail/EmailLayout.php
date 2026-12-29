<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Mail;

use Psl\Str;

/** What every HTML email Soirely sends shares with the invitation's (sc-3971): a font every mail app has, light only, the hidden inbox preview and its guard, and a 600px page. */
final class EmailLayout
{
    public const string FONT = 'Arial, Helvetica, sans-serif';

    /** Characters that keep a mail app from running the email's first words on after the preview text. */
    public static function runOnGuard(): string
    {
        return Str\repeat('&#847;&zwnj;&nbsp;', 40);
    }

    /** @param string $rows the rows of the 600px table, already escaped; $style is a stylesheet's rules, already safe */
    public static function document(string $lang, string $title, ?string $preview, string $rows, string $style = '', string $pagePadding = '24px 12px'): string
    {
        $e = static fn (string $text): string => \htmlspecialchars($text, \ENT_QUOTES | \ENT_HTML5, 'UTF-8');
        $page = EmailColours::PAGE;
        $styleBlock = '' === $style ? '' : "<style>\n{$style}\n</style>\n";
        $previewBlock = null === $preview ? '' : '<div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;mso-hide:all;">' . $e($preview) . self::runOnGuard() . "</div>\n";

        return <<<HTML
            <!DOCTYPE html>
            <html lang="{$e($lang)}">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="color-scheme" content="light">
            <meta name="supported-color-schemes" content="light">
            <title>{$e($title)}</title>
            {$styleBlock}</head>
            <body style="margin:0;padding:0;background:{$page};">
            {$previewBlock}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:{$page};">
            <tr><td align="center" style="padding:{$e($pagePadding)};">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;border-collapse:separate;">
            {$rows}
            </table>
            </td></tr>
            </table>
            </body>
            </html>
            HTML;
    }
}
