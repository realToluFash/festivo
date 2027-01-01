<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\Messaging\Sms\SmsSegmentCounter;
use Psl\Dict;
use Psl\Str;
use Psl\Type;

/** How a cue's SMS keeps within sc-3946's 3 parts, its STOP line included (sc-14611, sc-14700). */
final class CueSmsFit
{
    private const string ELLIPSIS = '…';

    /** What a shortened field drops before its ellipsis, so a cut never reads "Cibeles,…". */
    private const string CUT_AT = " \t\n\r,;:-–—";

    private const string PLAIN_ELLIPSIS = '...';

    private const int FIRST_ROUND_KEEPS = 10;

    /**
     * The fields give way in the order given, a character at a time, each ending in "…". A first round keeps each to its first 10 characters; only a text still over cuts them shorter, in the same order. A text that would otherwise go as GSM-7 ends them in "..." instead, since "…" would make the whole text Unicode. A cut no shorter than its field whole is not made.
     *
     * @param array<string, ?string>                   $fields
     * @param list<string>                             $order
     * @param callable(array<string, ?string>): string $text
     */
    public static function within(array $fields, array $order, callable $text): string
    {
        $shown = $fields;
        $ellipsis = SmsSegmentCounter::count($text($shown))->unicode ? self::ELLIPSIS : self::PLAIN_ELLIPSIS;
        $kept = Dict\map($fields, static fn (?string $field): int => Str\length($field ?? ''));

        foreach ([self::FIRST_ROUND_KEEPS, 1] as $floor) {
            foreach ($order as $field) {
                for ($length = $kept[$field] - 1; $length >= $floor && SmsSegmentCounter::count($text($shown))->parts > CueTextUses::TEXT_PARTS; --$length) {
                    $cut = Str\trim_right(Str\slice($fields[$field] ?? '', 0, Type\uint()->coerce($length)), self::CUT_AT) . $ellipsis;
                    if (Str\length($cut) < Str\length($fields[$field] ?? '')) {
                        $shown[$field] = $cut;
                        $kept[$field] = $length;
                    }
                }
            }
        }

        return $text($shown);
    }
}
