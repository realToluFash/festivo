<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

/** What an event already knows that a basis counts, read once; null where the area holding it has nothing yet. `ifAllCome` is the heads a per-head line has if everybody who has not said Not coming comes (sc-84). `staffCostMinor` is Staff rates' total, which the staff-time line costs (sc-101), and `menu` what the guests' picks cost, which a menu line costs (sc-163895). With `staffPayErased` the staff-time line has no cost to give (sc-206777). */
final readonly class QuantityFacts
{
    public function __construct(
        public int $onList,
        public int $accepted,
        public ?int $seatingTables,
        public ?int $staffHours,
        public int $eventDays,
        public int $ifAllCome,
        public int $staffCostMinor = 0,
        public ?MenuCost $menu = null,
        public bool $staffPayErased = false,
    ) {
    }
}
