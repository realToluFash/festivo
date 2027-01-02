<?php

declare(strict_types=1);

namespace App\Domain\Budget\Model;

use App\Domain\Budget\BudgetRange;

/** A budget at what the client is charged, and whether any line is charged other than at cost (sc-92). */
final readonly class ClientBudget
{
    public function __construct(
        public BudgetRange $range,
        public bool $marked,
    ) {
    }
}
