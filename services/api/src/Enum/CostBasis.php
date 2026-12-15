<?php

declare(strict_types=1);

namespace App\Enum;

/** What a budget line's rate is multiplied by (sc-83); QuantityResolver answers how many of each an event has. */
enum CostBasis: string
{
    case PerHead = 'per_head';
    case PerTable = 'per_table';
    case PerStaffHour = 'per_staff_hour';
    case PerDay = 'per_day';
    case Fixed = 'fixed';
    case FromMenu = 'from_menu';

    /** A fixed line's price is its amount; a staff-time line has none, its cost being Staff rates' (sc-101), and nor has a menu line, which costs each guest's pick (sc-163895). */
    public function isPriced(): bool
    {
        return self::PerStaffHour !== $this && self::FromMenu !== $this;
    }

    /** The lines with no rate each cost something the event holds once, so a budget holds at most one of each. */
    public function isOnePerBudget(): bool
    {
        return !$this->isPriced();
    }
}
