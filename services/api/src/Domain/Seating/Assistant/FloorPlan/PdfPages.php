<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use Psl\Iter;
use Psl\Math;
use Psl\Regex;
use Psl\Str\Byte;
use Psl\Vec;

/** How many pages a PDF has, read from its page tree, objects inside compressed object streams included, without a renderer ever opening a stranger's file. */
final class PdfPages
{
    /** What one object stream may open to: page objects are small, and a stream that opens past this is not read. */
    private const int OPENED_MAXIMUM_BYTES = 8_000_000;

    private const string PAGE = '/\/Type\s*\/Page(?![A-Za-z])/';

    private const string OBJECT = '/(?<number>\d{1,10})\s+\d{1,5}\s+obj\b(?<body>.*?)(?:endobj|\z)/s';

    /** @return int 0 when no page can be found, as in an encrypted or a broken file */
    public static function count(string $pdf): int
    {
        if (Regex\matches($pdf, '/\/Encrypt\b/')) {
            return 0;
        }

        $objects = [];
        $root = null;
        $at = 0;

        while (true) {
            $start = Byte\search($pdf, 'stream', $at);
            $head = Byte\slice($pdf, $at, null === $start ? null : Math\maxva(0, $start - $at));
            $root = self::lastReference($head, 'Root') ?? $root;

            foreach (Regex\every_match($head, self::OBJECT) ?? [] as $object) {
                $objects[(int) $object['number']] = $object['body'];
            }

            $end = null === $start ? null : Byte\search($pdf, 'endstream', $start);

            if (null === $start || null === $end) {
                break;
            }

            $dictionary = Byte\slice($head, Byte\search_last($head, 'obj') ?? 0);

            if (Regex\matches($dictionary, '/\/Type\s*\/ObjStm\b/')) {
                foreach (self::packed($dictionary, Byte\slice($pdf, $start + 6, Math\maxva(0, $end - $start - 6))) as $number => $body) {
                    $objects[$number] = $body;
                }
            }

            $at = $end + 9;
        }

        $inTree = null === $root ? 0 : self::inTree($objects, $root);

        return 0 === $inTree ? Iter\count(Vec\filter($objects, self::isPage(...))) : $inTree;
    }

    public static function isPdf(string $bytes): bool
    {
        return Byte\starts_with($bytes, '%PDF-');
    }

    private static function isPage(string $body): bool
    {
        return Regex\matches($body, self::PAGE);
    }

    /** An edited file keeps the old copy of what changed and appends the new (ISO 32000-1, 7.5.6): only what the last catalogue still leads to is a page.
     * @param array<int, string> $objects the last version of each, by number */
    private static function inTree(array $objects, int $root): int
    {
        $first = self::lastReference($objects[$root] ?? '', 'Pages');
        $waiting = null === $first ? [] : [$first];
        $seen = [];
        $pages = 0;

        for ($at = 0; isset($waiting[$at]); ++$at) {
            $number = $waiting[$at];
            $body = $objects[$number] ?? null;

            if (null === $body || isset($seen[$number])) {
                continue;
            }

            $seen[$number] = true;

            if (self::isPage($body)) {
                ++$pages;

                continue;
            }

            $kids = Regex\first_match($body, '/\/Kids\s*\[(?<kids>[^\]]*)\]/')['kids'] ?? '';

            foreach (Regex\every_match($kids, '/(?<number>\d{1,10})\s+\d{1,5}\s+R\b/') ?? [] as $kid) {
                $waiting[] = (int) $kid['number'];
            }
        }

        return $pages;
    }

    private static function lastReference(string $text, string $key): ?int
    {
        $last = Iter\last(Regex\every_match($text, '/\/' . $key . '\s+(?<number>\d{1,10})\s+\d{1,5}\s+R\b/') ?? []);

        return null === $last ? null : (int) $last['number'];
    }

    /** What an object stream holds: pairs of a number and an offset, then the objects from `/First` on (ISO 32000-1, 7.5.7).
     * @return array<int, string> by object number */
    private static function packed(string $dictionary, string $stream): array
    {
        /** @mago-expect lint:no-error-control-operator a damaged stream warns, and is read as holding nothing */
        $opened = @\gzuncompress(Byte\trim_left($stream, "\r\n"), self::OPENED_MAXIMUM_BYTES);
        $first = Regex\first_match($dictionary, '/\/First\s+(?<at>\d{1,10})/')['at'] ?? null;

        if (false === $opened || null === $first) {
            return [];
        }

        $first = Math\maxva(0, (int) $first);
        $pairs = Regex\every_match(Byte\slice($opened, 0, $first), '/(?<number>\d{1,10})\s+(?<offset>\d{1,10})/') ?? [];
        $held = [];

        foreach ($pairs as $index => $pair) {
            $from = $first + (int) $pair['offset'];
            $to = isset($pairs[$index + 1]) ? $first + (int) $pairs[$index + 1]['offset'] : Byte\length($opened);
            $held[(int) $pair['number']] = $from > Byte\length($opened) ? '' : Byte\slice($opened, $from, Math\maxva(0, $to - $from));
        }

        return $held;
    }
}
