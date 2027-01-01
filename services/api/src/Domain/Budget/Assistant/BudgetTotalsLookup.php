<?php

declare(strict_types=1);

namespace App\Domain\Budget\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Domain\Budget\Http\BudgetSerialiser;
use App\Enum\Permission;
use Symfony\Component\Uid\Uuid;

final readonly class BudgetTotalsLookup
{
    public function __construct(
        private ToolReach $toolReach,
        private BudgetSerialiser $budgetSerialiser,
    ) {
    }

    /**
     * The range, the cost per head and the whole ceiling as the budget's route gives them, in the event's currency; no line, vendor, quote, payer, payment or margin (sc-3992).
     *
     * @return array<string, mixed>
     */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/budget/totals', permission: Permission::BudgetRead, lookedAt: 'assistant.looked_at.budget_totals')]
    public function readBudgetTotals(ToolScope $scope, Uuid $eventId): array
    {
        $budget = $this->budgetSerialiser->range($this->toolReach->event($scope, $eventId));

        return [
            'currency' => $budget['currency'],
            'staffPayExcluded' => $budget['staffPayExcluded'],
            'confirmed' => $budget['confirmed'],
            'potential' => $budget['potential'],
            'perHead' => $budget['perHead'],
            'notPriced' => $budget['notPriced'],
            'ceiling' => $budget['ceiling']['whole'],
        ];
    }
}
