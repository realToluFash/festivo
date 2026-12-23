<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Enum\CostCategory;
use BcMath\Number;

/** A change that raises a total and leaves it above a ceiling: which ceiling, which figure, and both amounts in the minor unit (sc-90). */
final readonly class CeilingCrossing
{
    public function __construct(
        public ?CostCategory $category,
        public bool $settled,
        public Number $totalMinor,
        public int $ceilingMinor,
    ) {
    }
}
