<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

use Closure;

/** sc-144352: the plan's items, references, part keys, parts' names and features' names as one language words them, so a plan in parts can be fitted to the longest of them. */
final readonly class Wording
{
    /**
     * @param list<PlanItem>                                           $items      tables, rows, then single seats, each in reading order
     * @param array<string, string>                                    $refs       settled across the whole plan
     * @param Closure(list<PlanItem>, float, float, float, float): Key $keyAt      a part's key: its items, the size, the page's width and height, and where it starts
     * @param Closure(string): string                                  $partNameOf a part's name by its letter
     * @param list<FeatureMark>                                        $features   the room's features in centimetres, each named in this language (sc-145401)
     */
    public function __construct(
        public array $items,
        public array $refs,
        public Closure $keyAt,
        public Closure $partNameOf,
        public array $features = [],
    ) {
    }
}
