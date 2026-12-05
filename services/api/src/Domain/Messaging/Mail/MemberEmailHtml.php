<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Mail;

use App\Domain\Messaging\Model\RenderedNotification;
use Psl\Dict;
use Psl\Iter;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\Translation\MessageCatalogueInterface;
use Symfony\Component\Translation\TranslatorBagInterface;

/** A member's email as its HTML part, written from its plain-text part and adding no word to it (sc-99470). */
final class MemberEmailHtml
{
    private const string LINK = '/^(?:(?<label>.+?)\h*:\h+)?(?<url>https?:\/\/\S+)$/u';

    private const string WHY_KEY = '/\.(footer|why)(\.[a-z]+|EventDay)?$/i';

    /** @var array<string, list<non-empty-string>> */
    private array $whyLines = [];

    public function __construct(
        #[Autowire(service: 'translator')]
        private readonly TranslatorBagInterface $translations,
    ) {
    }

    public function of(RenderedNotification $notification, string $locale): string
    {
        $lines = Vec\values(Vec\filter(Str\split($notification->body, "\n"), static fn (string $line): bool => '' !== Str\trim($line)));
        $footAt = $this->footAt($lines, $locale);
        $card = null === $footAt ? $lines : Vec\slice($lines, 0, $footAt);
        $foot = null === $footAt ? [] : Vec\slice($lines, $footAt);

        if ([] !== $card && '--' === Str\trim($card[Iter\count($card) - 1]) && [] !== $foot) {
            $card = Vec\slice($card, 0, Iter\count($card) - 1);
        }

        $button = 1 === Iter\count(Vec\filter($lines, static fn (string $line): bool => null !== self::link($line)));
        $headingLine = $notification->headed && [] !== $lines ? $lines[0] : null;
        $preview = Iter\first(Vec\filter($lines, static fn (string $line): bool => $line !== $notification->subject && $line !== $headingLine));

        $heading = [] === $card ? '' : self::heading($card[0], $notification->headed || $card[0] === $notification->subject);
        $paragraphs = Str\join(Vec\map(Vec\slice($card, 1), static fn (string $line): string => self::paragraph($line, $button, $notification->code, 16, '24px', EmailColours::INK)), "\n");
        $secondary = EmailColours::INK_SECONDARY;
        $under = Str\join(Vec\map($foot, static fn (string $text): string => self::paragraph($text, $button, null, 13, '1.5', $secondary)), "\n");

        $page = EmailColours::PAGE;
        $cardColour = EmailColours::CARD;
        $border = EmailColours::BORDER;
        $lang = self::e($locale);
        $title = self::e($notification->subject);
        $previewBlock = null === $preview ? '' : '<div aria-hidden="true" style="display:none;max-height:0;overflow:hidden;mso-hide:all;">' . self::e($preview) . EmailLayout::runOnGuard() . '</div>';
        $footRow = '' === $under ? '' : '<tr><td align="center" style="padding:20px 8px 0 8px;text-align:center;">' . $under . '</td></tr>';

        return <<<HTML
            <!DOCTYPE html>
            <html lang="{$lang}">
            <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="color-scheme" content="light">
            <meta name="supported-color-schemes" content="light">
            <title>{$title}</title>
            <style>
            @media (min-width: 480px) {
              .card { padding: 32px !important; }
              .heading { font-size: 28px !important; line-height: 34px !important; }
            }
            @media (max-width: 479px) {
              .button { width: 100% !important; }
              .button a { padding: 14px 12px !important; }
            }
            </style>
            </head>
            <body style="margin:0;padding:0;background:{$page};">
            {$previewBlock}
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:{$page};">
            <tr><td align="center" style="padding:24px 12px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;border-collapse:separate;">
            <tr><td class="card" style="padding:24px 20px;background:{$cardColour};border:1px solid {$border};border-radius:16px;text-align:left;">
            {$heading}
            {$paragraphs}
            </td></tr>
            {$footRow}
            </table>
            </td></tr>
            </table>
            </body>
            </html>
            HTML;
    }

    /** A first line that is neither the subject nor the heading line is a body sentence, so it keeps the h1 element and takes the paragraph look. */
    private static function heading(string $line, bool $isHeading): string
    {
        $font = 'font-family:' . EmailLayout::FONT . ';';
        $ink = EmailColours::INK;

        return $isHeading
            ? '<h1 class="heading" style="margin:0 0 18px 0;' . $font . 'font-size:26px;line-height:32px;font-weight:bold;color:' . $ink . ';">' . self::e($line) . '</h1>'
            : '<h1 style="margin:0 0 18px 0;' . $font . 'font-size:16px;line-height:24px;font-weight:normal;color:' . $ink . ';overflow-wrap:anywhere;">' . self::e($line) . '</h1>';
    }

    private static function paragraph(string $line, bool $button, ?string $code, int $size, string $lineHeight, string $colour): string
    {
        $font = 'font-family:' . EmailLayout::FONT . ';';
        $ink = EmailColours::INK;
        $link = self::link($line);

        if (null !== $link && $button && null !== $link['label']) {
            $e = self::e(...);

            return <<<HTML
                <table role="presentation" class="button" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px 0;border-collapse:separate;"><tr>
                <td align="center" style="border:1.5px solid {$ink};border-radius:12px;background:#FFFFFF;">
                <a href="{$e($link['url'])}" style="display:block;padding:14px 24px;{$font}font-size:15px;line-height:20px;font-weight:bold;color:{$ink};text-decoration:none;text-align:center;overflow-wrap:anywhere;">{$e($link['label'])}</a>
                </td></tr></table>
                HTML;
        }

        if (null !== $link) {
            return '<p style="margin:0 0 8px 0;' . $font . 'font-size:' . $size . 'px;line-height:24px;"><a href="' . self::e($link['url']) . '" style="display:block;padding:10px 0;color:' . $colour . ';text-decoration:underline;overflow-wrap:anywhere;">' . self::e($link['label'] ?? $link['url']) . '</a></p>';
        }

        if (null !== $code && Str\trim($line) === $code) {
            return '<p style="margin:0 0 18px 0;' . $font . 'font-size:28px;line-height:36px;font-weight:bold;font-variant-numeric:tabular-nums;letter-spacing:0.1em;color:' . $colour . ';">' . self::e($line) . '</p>';
        }

        return '<p style="margin:0 0 18px 0;' . $font . 'font-size:' . $size . 'px;line-height:' . $lineHeight . ';color:' . $colour . ';overflow-wrap:anywhere;">' . self::e($line) . '</p>';
    }

    /** @return ?array{label: ?string, url: string} a line written as "{label}: {url}", with French's space before the colon, or as the bare address */
    private static function link(string $line): ?array
    {
        $match = Regex\first_match(Str\trim($line), self::LINK);

        return null === $match ? null : ['label' => '' === ($match['label'] ?? '') ? null : $match['label'], 'url' => $match['url']];
    }

    /**
     * @param list<string> $lines
     *
     * @return ?positive-int
     */
    private function footAt(array $lines, string $locale): ?int
    {
        $patterns = $this->whyLines($locale);

        for ($at = 1; $at < Iter\count($lines); ++$at) {
            foreach ($patterns as $pattern) {
                if (Regex\matches(Str\trim($lines[$at]), $pattern)) {
                    return $at;
                }
            }
        }

        return null;
    }

    /** @return list<non-empty-string> every "You're getting this because…" line the catalogues have in this language, its placeholders open */
    private function whyLines(string $locale): array
    {
        if (isset($this->whyLines[$locale])) {
            return $this->whyLines[$locale];
        }

        /** @var array<non-empty-string, true> $patterns */
        $patterns = [];

        for ($catalogue = $this->translations->getCatalogue($locale); null !== $catalogue; $catalogue = $catalogue->getFallbackCatalogue()) {
            foreach (self::messages($catalogue) as $key => $message) {
                $pattern = Regex\matches($key, self::WHY_KEY) ? self::pattern($message) : null;

                if (null !== $pattern) {
                    $patterns[$pattern] = true;
                }
            }
        }

        return $this->whyLines[$locale] = Vec\keys($patterns);
    }

    /** @return array<string, string> */
    private static function messages(MessageCatalogueInterface $catalogue): array
    {
        $messages = [];

        foreach ($catalogue->getDomains() as $domain) {
            $messages = Dict\merge($messages, Type\dict(Type\string(), Type\string())->coerce($catalogue->all($domain)));
        }

        return $messages;
    }

    /** @return ?non-empty-string null when too little of the line is fixed to tell it from another */
    private static function pattern(string $message): ?string
    {
        $parts = [];
        $fixed = '';
        $depth = 0;
        $literal = '';

        foreach (Str\chunk(Str\replace($message, "''", "'")) as $character) {
            if ('{' === $character) {
                if (0 === $depth) {
                    $parts[] = \preg_quote($literal, '/');
                    $fixed .= $literal;
                    $literal = '';
                }

                ++$depth;
            } elseif ('}' === $character && 0 < $depth) {
                --$depth;

                if (0 === $depth) {
                    $parts[] = '.+?';
                }
            } elseif (0 === $depth) {
                $literal .= $character;
            }
        }

        $parts[] = \preg_quote($literal, '/');
        $fixed .= $literal;

        return 12 > Str\length(Str\trim($fixed)) ? null : '/^' . Str\join($parts, '') . '$/u';
    }

    private static function e(string $text): string
    {
        return \htmlspecialchars($text, \ENT_QUOTES | \ENT_HTML5, 'UTF-8');
    }
}
