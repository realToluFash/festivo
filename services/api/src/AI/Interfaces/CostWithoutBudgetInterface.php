<?php

declare(strict_types=1);

namespace App\AI\Interfaces;

use App\AI\Tool\Tool;
use App\Enum\AssistantContext;

interface CostWithoutBudgetInterface
{
    /**
     * What to answer a cost question in an area that costs changes when this turn was not offered the costing (sc-108, Permission and cost), null where nothing needs saying.
     *
     * @param list<Tool> $offered what this turn offers the model
     */
    public function section(AssistantContext $context, array $offered, string $locale): ?string;
}
