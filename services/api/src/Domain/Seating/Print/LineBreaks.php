<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use Closure;
use Psl\Regex;
use Psl\Str;

/** How many lines the render service sets a paragraph in under `overflow-wrap: anywhere` (sc-137985): it breaks after a space or a hyphen and beside an East Asian letter first, and a word wider than the line starts a line of its own and breaks inside itself at the edge, with no hyphen. PlanKey::wrapWhole breaks by its own rule: the key draws its own lines rather than predicting the renderer's. */
final class LineBreaks
{
    private const string EAST_ASIAN = '[\p{Han}\p{Hiragana}\p{Katakana}\p{Hangul}]';

    private const string BREAKS = '/(?<=[\s-])|(?<=' . self::EAST_ASIAN . ')|(?=' . self::EAST_ASIAN . ')/u';

    /** Whether the text holds an East Asian letter, which the render service sets from Noto Sans CJK on a taller line. */
    public static function eastAsian(string $text): bool
    {
        return Regex\matches($text, '/' . self::EAST_ASIAN . '/u');
    }

    /** @param Closure(string): float $width how wide a run of the text is set, in the unit of $across */
    public static function count(string $text, float $across, Closure $width): int
    {
        $lines = 1;
        $used = 0.0;

        foreach (Str\split(Regex\replace($text, self::BREAKS, "\n"), "\n") as $piece) {
            $inked = $width(Str\trim_right($piece));

            if ($used > 0 && $used + $inked > $across) {
                ++$lines;
                $used = 0.0;
            }

            if ($inked <= $across) {
                $used += $width($piece);

                continue;
            }

            foreach (\grapheme_str_split($piece) ?: Str\chunk($piece) as $letter) {
                $wide = $width($letter);

                if ($used > 0 && $used + $wide > $across && '' !== Str\trim($letter)) {
                    ++$lines;
                    $used = 0.0;
                }

                $used += $wide;
            }
        }

        return $lines;
    }
}
