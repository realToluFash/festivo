<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print;

use App\Domain\Seating\Print\Model\PlanItem;
use Collator;
use Psl\Regex;
use Psl\Str;
use Psl\Type;
use Psl\Vec;

/** sc-111738's reference rule (AC bullet 4), settled across the whole plan: its own name where it fits the reference's place, no wider than "888" at 7 pt; else the number its name ends with, unless that is another item's name or reference; else the lowest number from 1 that is neither. Ties go in the order the names sort in the sheet's language. */
final readonly class ItemReferences
{
    public const float LEAST_PT = 7.0;

    /**
     * @param list<PlanItem> $items
     *
     * @return array<string, string> each item's reference by its id
     */
    public static function of(array $items, string $locale): array
    {
        $order = self::collator($locale);
        $sorted = Vec\sort($items, static fn (PlanItem $a, PlanItem $b): int => (int) $order->compare(Str\trim($a->name), Str\trim($b->name)));
        $names = [];
        foreach ($items as $item) {
            $names[Str\trim($item->name)] = true;
            $names[Str\trim($item->own)] = true;
        }
        $refs = [];
        $given = [];

        foreach ($sorted as $item) {
            $own = Str\trim($item->own);
            if (self::short($own)) {
                $refs[$item->id] = $own;
                $given[$own] = true;
            }
        }
        foreach ($sorted as $item) {
            $number = Regex\first_match(Str\trim($item->name), '/(\d+)$/', Type\shape([1 => Type\string()], true))[1] ?? null;
            if (isset($refs[$item->id]) || null === $number || !self::short($number) || isset($names[$number]) || isset($given[$number])) {
                continue;
            }
            $refs[$item->id] = $number;
            $given[$number] = true;
        }
        $next = 1;
        foreach ($sorted as $item) {
            if (isset($refs[$item->id])) {
                continue;
            }
            while (isset($names[(string) $next]) || isset($given[(string) $next])) {
                ++$next;
            }
            $refs[$item->id] = (string) $next;
            $given[(string) $next] = true;
        }

        return $refs;
    }

    public static function collator(string $locale): Collator
    {
        $collator = new Collator($locale);
        $collator->setAttribute(Collator::NUMERIC_COLLATION, Collator::ON);

        return $collator;
    }

    private static function short(string $text): bool
    {
        return '' !== $text
            && !Regex\matches($text, '/\s/u')
            && InstrumentSans::width($text, self::LEAST_PT) <= InstrumentSans::width('888', self::LEAST_PT) + 1e-9;
    }
}
