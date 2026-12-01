<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue;

use App\Entity\ScheduleItem;
use Psl\Regex;
use Psl\Str;

/** An item's owner as the cue links see it (sc-3896): names that differ only in case and spacing are one owner. */
final class OwnerName
{
    public static function keyOf(string $name): string
    {
        return Str\lowercase(self::spaced($name));
    }

    /**
     * Each owner named as on their earliest item; items with no owner are on no one's link.
     *
     * @param list<ScheduleItem> $items by start, as ScheduleItemRepository::findOnEvent gives them
     *
     * @return array<string, string> names by key, in the order of their earliest item
     */
    public static function namesOn(array $items): array
    {
        $names = [];

        foreach ($items as $item) {
            $name = self::spaced($item->getOwnerName() ?? '');
            $key = Str\lowercase($name);

            if ('' !== $key && !isset($names[$key])) {
                $names[$key] = $name;
            }
        }

        return $names;
    }

    public static function owns(ScheduleItem $item, string $key): bool
    {
        return '' !== $key && self::keyOf($item->getOwnerName() ?? '') === $key;
    }

    private static function spaced(string $name): string
    {
        return Str\trim(Regex\replace($name, '/\s+/u', ' '));
    }
}
