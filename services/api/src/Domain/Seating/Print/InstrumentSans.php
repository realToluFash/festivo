<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use Normalizer;
use Psl\Html;
use Psl\Str;
use Psl\Type;

/** How wide the render service sets a line of Instrument Sans SemiBold, from the font's own advance widths in em; the Floor plan's names and counts are set in it, at 600 or at 500, which is narrower. Its characters are the keys of ADVANCE. */
final class InstrumentSans
{
    /** The face a paper is set in, with the Noto families the render service falls back to for what it lacks; `.noto` sets a run in Noto alone. */
    public const string CSS = <<<'CSS'
        html { font-family: 'Instrument Sans', 'Noto Sans', 'Noto Sans Arabic', 'Noto Sans CJK SC', 'Noto Sans CJK JP', 'Noto Sans CJK KR', sans-serif; }
        .noto { font-family: 'Noto Sans', 'Noto Sans Arabic', 'Noto Sans CJK SC', 'Noto Sans CJK JP', 'Noto Sans CJK KR', sans-serif; }

        CSS;

    /** A letter the font lacks comes from Noto, at most this wide, and an East Asian one at a whole em. */
    private const float OTHER = 0.75;

    private const array ADVANCE = [
        ' ' => 0.193, '!' => 0.295, '"' => 0.449, '#' => 0.727, '$' => 0.637, '%' => 0.786, '&' => 0.768, "'" => 0.256, '(' => 0.439, ')' => 0.439, '*' => 0.43, '+' => 0.544, ',' => 0.275,
        '-' => 0.493, '.' => 0.275, '/' => 0.444, '0' => 0.677, '1' => 0.387, '2' => 0.557, '3' => 0.579, '4' => 0.615, '5' => 0.581, '6' => 0.615, '7' => 0.561, '8' => 0.598,
        '9' => 0.619, ':' => 0.275, ';' => 0.275, '<' => 0.544, '=' => 0.544, '>' => 0.544, '?' => 0.58, '@' => 0.867, 'A' => 0.733, 'B' => 0.645, 'C' => 0.747, 'D' => 0.755,
        'E' => 0.63, 'F' => 0.594, 'G' => 0.764, 'H' => 0.725, 'I' => 0.254, 'J' => 0.427, 'K' => 0.712, 'L' => 0.589, 'M' => 0.898, 'N' => 0.725, 'O' => 0.794, 'P' => 0.667,
        'Q' => 0.806, 'R' => 0.664, 'S' => 0.637, 'T' => 0.664, 'U' => 0.704, 'V' => 0.733, 'W' => 1.087, 'X' => 0.707, 'Y' => 0.7, 'Z' => 0.631, '[' => 0.439, '\\' => 0.444,
        ']' => 0.439, '^' => 0.544, '_' => 0.466, '`' => 0.354, 'a' => 0.558, 'b' => 0.621, 'c' => 0.552, 'd' => 0.621, 'e' => 0.571, 'f' => 0.37, 'g' => 0.621, 'h' => 0.612,
        'i' => 0.26, 'j' => 0.26, 'k' => 0.558, 'l' => 0.26, 'm' => 0.941, 'n' => 0.612, 'o' => 0.597, 'p' => 0.621, 'q' => 0.621, 'r' => 0.39, 's' => 0.494, 't' => 0.406,
        'u' => 0.604, 'v' => 0.536, 'w' => 0.8, 'x' => 0.587, 'y' => 0.536, 'z' => 0.513, '{' => 0.439, '|' => 0.234, '}' => 0.439, '~' => 0.544, "\u{a0}" => 0.193, '¡' => 0.295,
        '¢' => 0.552, '£' => 0.6, '¥' => 0.64, '§' => 0.519, '¨' => 0.487, '©' => 0.823, 'ª' => 0.375, '«' => 0.547, '®' => 0.823, '¯' => 0.411, '°' => 0.373, '´' => 0.354,
        '¶' => 0.663, '·' => 0.144, '¸' => 0.301, 'º' => 0.411, '»' => 0.547, '¿' => 0.58, 'À' => 0.733, 'Á' => 0.733, 'Â' => 0.733, 'Ã' => 0.733, 'Ä' => 0.733, 'Å' => 0.733,
        'Æ' => 0.967, 'Ç' => 0.747, 'È' => 0.63, 'É' => 0.63, 'Ê' => 0.63, 'Ë' => 0.63, 'Ì' => 0.254, 'Í' => 0.254, 'Î' => 0.254, 'Ï' => 0.254, 'Ð' => 0.765, 'Ñ' => 0.725,
        'Ò' => 0.794, 'Ó' => 0.794, 'Ô' => 0.794, 'Õ' => 0.794, 'Ö' => 0.794, '×' => 0.544, 'Ø' => 0.794, 'Ù' => 0.704, 'Ú' => 0.704, 'Û' => 0.704, 'Ü' => 0.704, 'Ý' => 0.7,
        'Þ' => 0.664, 'ß' => 0.631, 'à' => 0.558, 'á' => 0.558, 'â' => 0.558, 'ã' => 0.558, 'ä' => 0.558, 'å' => 0.558, 'æ' => 0.88, 'ç' => 0.552, 'è' => 0.571, 'é' => 0.571,
        'ê' => 0.571, 'ë' => 0.571, 'ì' => 0.26, 'í' => 0.26, 'î' => 0.26, 'ï' => 0.26, 'ð' => 0.608, 'ñ' => 0.612, 'ò' => 0.597, 'ó' => 0.597, 'ô' => 0.597, 'õ' => 0.597,
        'ö' => 0.597, '÷' => 0.544, 'ø' => 0.597, 'ù' => 0.604, 'ú' => 0.604, 'û' => 0.604, 'ü' => 0.604, 'ý' => 0.536, 'þ' => 0.621, 'ÿ' => 0.536, 'Ā' => 0.733, 'ā' => 0.558,
        'Ă' => 0.733, 'ă' => 0.558, 'Ą' => 0.733, 'ą' => 0.558, 'Ć' => 0.747, 'ć' => 0.552, 'Ċ' => 0.747, 'ċ' => 0.552, 'Č' => 0.747, 'č' => 0.552, 'Ď' => 0.755, 'ď' => 0.701,
        'Đ' => 0.765, 'đ' => 0.621, 'Ē' => 0.63, 'ē' => 0.571, 'Ė' => 0.63, 'ė' => 0.571, 'Ę' => 0.63, 'ę' => 0.571, 'Ě' => 0.63, 'ě' => 0.571, 'Ğ' => 0.764, 'ğ' => 0.621,
        'Ġ' => 0.764, 'ġ' => 0.621, 'Ģ' => 0.764, 'ģ' => 0.621, 'Ħ' => 0.747, 'ħ' => 0.612, 'Ī' => 0.254, 'ī' => 0.26, 'Į' => 0.254, 'į' => 0.26, 'İ' => 0.254, 'ı' => 0.26,
        'Ĳ' => 0.681, 'ĳ' => 0.511, 'Ķ' => 0.712, 'ķ' => 0.558, 'Ĺ' => 0.589, 'ĺ' => 0.26, 'Ļ' => 0.589, 'ļ' => 0.26, 'Ľ' => 0.589, 'ľ' => 0.34, 'Ł' => 0.593, 'ł' => 0.293,
        'Ń' => 0.725, 'ń' => 0.612, 'Ņ' => 0.725, 'ņ' => 0.612, 'Ň' => 0.725, 'ň' => 0.612, 'Ŋ' => 0.72, 'ŋ' => 0.612, 'Ō' => 0.794, 'ō' => 0.597, 'Ő' => 0.794, 'ő' => 0.597,
        'Œ' => 1.081, 'œ' => 0.948, 'Ŕ' => 0.664, 'ŕ' => 0.39, 'Ŗ' => 0.664, 'ŗ' => 0.39, 'Ř' => 0.664, 'ř' => 0.39, 'Ś' => 0.637, 'ś' => 0.494, 'Ş' => 0.637, 'ş' => 0.494,
        'Š' => 0.637, 'š' => 0.494, 'Ť' => 0.664, 'ť' => 0.406, 'Ū' => 0.704, 'ū' => 0.604, 'Ŭ' => 0.704, 'ŭ' => 0.604, 'Ů' => 0.704, 'ů' => 0.604, 'Ű' => 0.704, 'ű' => 0.604,
        'Ų' => 0.704, 'ų' => 0.604, 'Ŵ' => 1.087, 'ŵ' => 0.8, 'Ŷ' => 0.7, 'ŷ' => 0.536, 'Ÿ' => 0.7, 'Ź' => 0.631, 'ź' => 0.513, 'Ż' => 0.631, 'ż' => 0.513, 'Ž' => 0.631,
        'ž' => 0.513, '’' => 0.275, '‘' => 0.275, '“' => 0.471, '”' => 0.471, '–' => 0.599, '—' => 0.899, '…' => 0.728, '€' => 0.715,
    ];

    public static function width(string $text, float $size): float
    {
        $em = 0.0;
        foreach (self::characters($text) as $one) {
            $em += self::ADVANCE[$one] ?? (2 === Str\width(Str\slice($one, 0, 1)) ? 1.0 : self::OTHER);
        }

        return $em * $size;
    }

    /** The text as HTML, each run of characters the font lacks in a span of class "noto": the renderer falls back one code point at a time, so "ẹ́" would take its letter from Noto and its accent from Instrument Sans, set apart (sc-5032). */
    public static function html(string $text): string
    {
        $html = '';
        $run = '';
        foreach (self::characters($text) as $one) {
            if (isset(self::ADVANCE[$one])) {
                $html .= self::noto($run) . Html\encode_special_characters($one);
                $run = '';
            } else {
                $run .= $one;
            }
        }

        return $html . self::noto($run);
    }

    /** @return list<string> each character as a reader sees it, composed where Unicode can */
    private static function characters(string $text): array
    {
        $composed = \normalizer_normalize($text, Normalizer::FORM_C);
        $characters = \grapheme_str_split(false === $composed ? $text : $composed);

        return false === $characters ? Str\chunk($text) : Type\vec(Type\string())->coerce($characters);
    }

    private static function noto(string $run): string
    {
        return '' === $run ? '' : '<span class="noto">' . Html\encode_special_characters($run) . '</span>';
    }
}
