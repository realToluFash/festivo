<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\Key;
use App\Domain\Seating\Print\Model\KeyRow;
use App\Domain\Seating\Print\Model\PlanItem;
use Psl\Iter;
use Psl\Math;
use Psl\Regex;
use Psl\Str;
use Psl\Vec;

/** sc-111738's key on the same page (ISO 6433), set in columns right of the plan, filled top to bottom: grouped by section in the plan's order, then the items in none; each row the reference, the name as typed and wrapping whole, and taken of seats. */
final readonly class PlanKey
{
    public const float RIGHT = 36.0;

    public const float GAP = 12.0;

    public const float FOOT = 60.0;

    public const float HEAD_PT = 9.0;

    public const float COL_GAP = 6.0;

    public const float CELL_GAP = 3.0;

    /** The font's own advances run up to 6% under Instrument Sans 500 on lowercase words. */
    private const float NAME_ROOM = 1.06;

    private const float NAME_MOST = 6.0;

    private const float BOLD = 1.04;

    /**
     * @param list<PlanItem>        $items    in the key's order: tables, rows, then single seats, each in reading order
     * @param array<string, string> $refs
     * @param array<string, string> $sections each section's name by its id, in the plan's order
     */
    public static function of(array $items, array $refs, float $px, float $w, float $h, float $top, array $sections, string $noSection, string $heading, string $locale): Key
    {
        $lead = $px * 1.25;
        $most = self::NAME_MOST * $px;
        $nameW = 0.0;
        foreach ($items as $item) {
            $whole = self::nameWidth(Str\trim($item->name), $px);
            $nameW = Math\maxva($nameW, $whole <= $most ? $whole : 0.0);
            foreach (Regex\split(Str\trim($item->name), '/ |(?<=-)/u') as $word) {
                $nameW = Math\maxva($nameW, self::nameWidth($word, $px));
            }
        }
        $nameW = Math\minva($most, $nameW);
        $refW = Math\maxva(0.0, 0.0, ...Vec\map($items, static fn (PlanItem $item): float => InstrumentSans::width($refs[$item->id] ?? '', $px) * self::BOLD));
        $countW = Math\maxva(0.0, 0.0, ...Vec\map($items, static fn (PlanItem $item): float => InstrumentSans::width($item->count, $px)));
        $colW = $refW + self::CELL_GAP + $nameW + self::CELL_GAP + $countW;

        $used = Vec\filter(Vec\keys($sections), static fn (string $id): bool => Iter\any($items, static fn (PlanItem $item): bool => $item->section === $id));
        $groups = [] === $used
            ? [[null, $items]]
            : Vec\filter([
                ...Vec\map($used, static fn (string $id): array => [$sections[$id], Vec\filter($items, static fn (PlanItem $item): bool => $item->section === $id)]),
                [$noSection, Vec\filter($items, static fn (PlanItem $item): bool => null === $item->section)],
            ], static fn (array $group): bool => [] !== $group[1]);

        $order = ItemReferences::collator($locale);
        $first = $top + self::HEAD_PT * 1.3 + ItemReferences::LEAST_PT * 1.3 + 6;
        $foot = $h - self::FOOT;
        $placed = [];
        $col = 0;
        $y = $first;

        foreach ($groups as [$name, $members]) {
            $members = Vec\sort($members, static fn (PlanItem $a, PlanItem $b): int => (int) $order->compare($refs[$a->id] ?? '', $refs[$b->id] ?? ''));
            foreach ($members as $at => $item) {
                $lines = self::wrapWhole(Str\trim($item->name), $nameW, $px);
                $tall = Math\maxva(1, Iter\count($lines)) * $lead;
                $head = 0 === $at && null !== $name ? $lead * 1.4 : 0.0;
                if ($y + $head + $tall > $foot && $y > $first) {
                    ++$col;
                    $y = $first;
                }
                if (null !== $name && $head > 0) {
                    $placed[] = [null, [$name], '', $y + $lead / 2, $col];
                    $y += $head;
                }
                $placed[] = [$refs[$item->id] ?? '', $lines, $item->count, $y + $lead / 2, $col];
                $y += $tall;
            }
        }

        $cols = $col + 1;
        $width = Math\maxva($cols * $colW + ($cols - 1) * self::COL_GAP, InstrumentSans::width($heading, self::HEAD_PT) * self::BOLD);
        $x0 = $w - self::RIGHT - $width;
        $rows = Vec\map($placed, static fn (array $one): KeyRow => new KeyRow($one[0], $one[1], $one[2], $x0 + $one[4] * ($colW + self::COL_GAP), $one[3], $one[4]));
        $fits = Iter\all($rows, static fn (KeyRow $row): bool => $row->y - $lead / 2 + Math\maxva(1, Iter\count($row->lines)) * $lead <= $foot + 1e-6);

        return new Key($px, $lead, $x0, $top, $width, $refW, $nameW, $countW, $colW, $cols, $rows, $fits);
    }

    /** @return list<string> the name as typed, broken only at its spaces, then after a hyphen, then inside a word wider than the column; never cut or shrunk, each line keeping the space it broke at */
    public static function wrapWhole(string $text, float $most, float $px): array
    {
        $pieces = [];
        foreach (Str\split($text, ' ') as $at => $word) {
            foreach (self::piecesOf($word, $most, $px) as $index => $part) {
                $pieces[] = [$part, $at > 0 && 0 === $index];
            }
        }
        $lines = [];
        foreach ($pieces as [$piece, $spaced]) {
            $last = Iter\last($lines);
            $joined = ($last ?? '') . ($spaced ? ' ' : '') . $piece;
            if (null !== $last && self::nameWidth(Str\trim_right($joined), $px) <= $most) {
                $lines[Iter\count($lines) - 1] = $joined;
            } elseif (null !== $last) {
                if ($spaced) {
                    $lines[Iter\count($lines) - 1] = $last . ' ';
                }
                $lines[] = $piece;
            } else {
                $lines[] = $piece;
            }
        }

        return $lines;
    }

    /** @return list<string> */
    private static function piecesOf(string $word, float $most, float $px): array
    {
        if (self::nameWidth($word, $px) <= $most) {
            return [$word];
        }
        $parts = Regex\split($word, '/(?<=-)/u');
        if (Iter\count($parts) > 1) {
            return Vec\flat_map($parts, static fn (string $part): array => self::piecesOf($part, $most, $px));
        }
        $out = [''];
        foreach (Str\chunk($word) as $one) {
            $last = $out[Iter\count($out) - 1];
            if ('' !== $last && self::nameWidth($last . $one, $px) > $most) {
                $out[] = $one;
            } else {
                $out[Iter\count($out) - 1] = $last . $one;
            }
        }

        return $out;
    }

    private static function nameWidth(string $text, float $px): float
    {
        return InstrumentSans::width($text, $px) * self::NAME_ROOM;
    }
}
