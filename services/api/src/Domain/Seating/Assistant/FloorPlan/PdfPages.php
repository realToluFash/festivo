<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use Psl\Iter;
use Psl\Math;
use Psl\Regex;
use Psl\Str\Byte;

/** How many pages a PDF has, read from its page objects, those inside compressed object streams included, without a renderer ever opening a stranger's file. */
final class PdfPages
{
    /** What one object stream may open to: page objects are small, and a stream that opens past this is not read. */
    private const int OPENED_MAXIMUM_BYTES = 8_000_000;

    private const string PAGE = '/\/Type\s*\/Page(?![A-Za-z])/';

    /** @return int 0 when no page can be found, as in an encrypted or a broken file */
    public static function count(string $pdf): int
    {
        if (Regex\matches($pdf, '/\/Encrypt\b/')) {
            return 0;
        }

        $pages = 0;
        $plain = '';
        $at = 0;

        while (null !== ($start = Byte\search($pdf, 'stream', $at))) {
            $head = Byte\slice($pdf, $at, Math\maxva(0, $start - $at));
            $plain .= $head;
            $end = Byte\search($pdf, 'endstream', $start);

            if (null === $end) {
                break;
            }

            $dictionary = Byte\slice($head, Byte\search_last($head, 'obj') ?? 0);

            if (Regex\matches($dictionary, '/\/Type\s*\/ObjStm\b/')) {
                /** @mago-expect lint:no-error-control-operator a damaged stream warns, and is read as holding no pages */
                $opened = @\gzuncompress(Byte\trim_left(Byte\slice($pdf, $start + 6, Math\maxva(0, $end - $start - 6)), "\r\n"), self::OPENED_MAXIMUM_BYTES);
                $pages += false === $opened ? 0 : self::pagesIn($opened);
            }

            $at = $end + 9;
        }

        return $pages + self::pagesIn($plain . Byte\slice($pdf, $at));
    }

    public static function isPdf(string $bytes): bool
    {
        return Byte\starts_with($bytes, '%PDF-');
    }

    private static function pagesIn(string $objects): int
    {
        return Iter\count(Regex\every_match($objects, self::PAGE) ?? []);
    }
}
