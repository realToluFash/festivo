<?php

declare(strict_types=1);

namespace App\Domain\Guest\Reminder;

use App\Domain\Messaging\Mail\EmailColours;
use App\Domain\Messaging\Mail\EmailLayout;
use Psl\Str;
use Psl\Vec;

/** Before you come's HTML part (sc-160229), drawn from the blocks its plain-text part is written from, under the invitation's rules (sc-3971). */
final class BeforeYouComeHtml
{
    private const string BODY = 'font-family:' . EmailLayout::FONT . ';font-size:16px;line-height:24px;color:' . EmailColours::INK . ';';

    private const string SMALL = 'font-family:' . EmailLayout::FONT . ';font-size:13px;line-height:19px;color:' . EmailColours::INK_SECONDARY . ';';

    /** @param list<BeforeYouComeBlock> $blocks */
    public static function of(string $title, string $preview, array $blocks, string $locale): string
    {
        $letter = Str\join(Vec\map(Vec\filter($blocks, static fn (BeforeYouComeBlock $block): bool => !$block->isFoot()), self::block(...)), "\n");
        $foot = Str\join(Vec\map(
            Vec\flat_map(Vec\filter($blocks, static fn (BeforeYouComeBlock $block): bool => $block->isFoot()), static fn (BeforeYouComeBlock $block): array => $block->rows),
            static fn (BeforeYouComeRow $row): string => '<tr><td style="padding:0 0 6px 0;' . self::SMALL . '">' . self::row($row, self::SMALL) . '</td></tr>',
        ), "\n");
        $border = EmailColours::BORDER;

        return EmailLayout::document($locale, $title, $preview, <<<HTML
            <tr><td style="padding:16px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            {$letter}
            <tr><td style="padding:12px 0 0 0;border-top:1px solid {$border};">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
            {$foot}
            </table>
            </td></tr>
            </table>
            </td></tr>
            HTML, pagePadding: '16px 8px');
    }

    private static function block(BeforeYouComeBlock $block): string
    {
        $owes = $block->isOwes();
        $inner = '';
        $items = [];

        foreach ($block->rows as $row) {
            if (BeforeYouComeRowKind::Item === $row->kind) {
                $items[] = '<li style="margin:0;' . self::BODY . '">' . self::e($row->text) . '</li>';

                continue;
            }

            $inner .= self::list($items);
            $items = [];
            $style = (BeforeYouComeRowKind::Heading === $row->kind && !$owes) || BeforeYouComeRowKind::Quiet === $row->kind ? self::SMALL : self::BODY;
            $inner .= '<tr><td style="padding:0 0 4px 0;' . $style . '">' . self::row($row, $style) . "</td></tr>\n";
        }

        $inner .= self::list($items);
        $rows = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">' . "\n" . $inner . '</table>';
        $box = $owes
            ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;"><tr><td style="padding:16px 20px;border:1px solid ' . EmailColours::BORDER . ';border-radius:12px;">' . $rows . '</td></tr></table>'
            : $rows;

        return '<tr><td style="padding:0 0 12px 0;">' . $box . "</td></tr>\n";
    }

    /** @param list<string> $items */
    private static function list(array $items): string
    {
        return [] === $items ? '' : '<tr><td style="padding:0 0 4px 0;' . self::BODY . '"><ul style="margin:0 0 0 20px;padding:0;">' . Str\join($items, '') . "</ul></td></tr>\n";
    }

    private static function row(BeforeYouComeRow $row, string $style): string
    {
        $text = self::e($row->text);
        $url = self::e($row->url ?? '');
        $font = EmailLayout::FONT;
        $ink = EmailColours::INK;

        return match ($row->kind) {
            BeforeYouComeRowKind::Link => '<a href="' . $url . '" style="display:inline-block;font-family:' . $font . ';line-height:48px;' . (self::SMALL === $style ? 'font-size:13px;color:' . EmailColours::INK_SECONDARY . ';' : 'font-size:16px;font-weight:bold;color:' . EmailColours::ACCENT_TEXT . ';') . 'text-decoration:underline;">' . $text . '</a>',
            BeforeYouComeRowKind::Button, BeforeYouComeRowKind::StrongButton => '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate;margin:6px 0 0 0;"><tr>'
                . '<td style="border:1.5px solid ' . $ink . ';border-radius:12px;background:' . (BeforeYouComeRowKind::StrongButton === $row->kind ? $ink : EmailColours::CARD) . ';">'
                . '<a href="' . $url . '" style="display:block;padding:12px 20px;font-family:' . $font . ';font-size:15px;line-height:21px;font-weight:bold;color:' . (BeforeYouComeRowKind::StrongButton === $row->kind ? EmailColours::CARD : $ink) . ';text-decoration:none;">' . $text . '</a>'
                . '</td></tr></table>',
            BeforeYouComeRowKind::Heading, BeforeYouComeRowKind::Text, BeforeYouComeRowKind::Quiet, BeforeYouComeRowKind::Item => $text,
        };
    }

    private static function e(string $text): string
    {
        return \htmlspecialchars($text, \ENT_QUOTES | \ENT_HTML5, 'UTF-8');
    }
}
