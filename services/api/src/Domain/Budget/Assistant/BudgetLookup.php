<?php

declare(strict_types=1);

namespace App\Domain\Budget\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Resource\ResourceContent;
use App\AI\Tool\AssistantTool;
use App\AI\Tool\Proposal;
use App\AI\Tool\ToolArgument;
use App\AI\Tool\ToolContext;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Enum\AssistantContext;
use App\Enum\Permission;
use App\Enum\ProposalField;
use App\Enum\ToolAccess;
use Symfony\Component\Uid\Uuid;

/** The Budget area's resources and tools (sc-108), each loading its event through the asking person's grants. */
final readonly class BudgetLookup
{
    public const string COST_CHANGE = 'cost_change';

    public function __construct(
        private ToolReach $toolReach,
        private BudgetAssistant $budgetAssistant,
    ) {
    }

    /** Costs and the counts their bases use, and nothing a cost was not computed from (GDPR Art. 5(1)(c)). */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/budget', permission: Permission::BudgetRead, lookedAt: 'assistant.looked_at.budget')]
    public function readBudget(ToolScope $scope, Uuid $eventId): ResourceContent
    {
        return $this->budgetAssistant->budget($this->toolReach->event($scope, $eventId), $scope->user);
    }

    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/budget/history', permission: Permission::BudgetRead, lookedAt: 'assistant.looked_at.budget_history')]
    public function readHistory(ToolScope $scope, Uuid $eventId): ResourceContent
    {
        return $this->budgetAssistant->history($this->toolReach->event($scope, $eventId), $scope->user);
    }

    /**
     * A cost question is answered in every area of an event (sc-108), so every context that has one; an enquiry has no budget.
     *
     * @return array<string, mixed>
     */
    #[ToolContext(AssistantContext::Organiser, AssistantContext::Overview, AssistantContext::Seating, AssistantContext::Messages, AssistantContext::Schedule, AssistantContext::Budget)]
    #[AssistantTool(
        name: self::COST_CHANGE,
        description: 'What a change would cost, from the event’s budget: guests added, tables, staff hours or days, each as a whole number added (negative to take away). Any other change is costed by setting other to true, and is answered as one that cannot be costed.',
        access: ToolAccess::Read,
        permission: Permission::BudgetRead,
    )]
    public function costChange(
        ToolScope $scope,
        #[ToolArgument('The event’s id.')]
        Uuid $eventId,
        #[ToolArgument('Guests added to the list.')]
        int $guests = 0,
        #[ToolArgument('Tables added, or taken away when negative.')]
        int $tables = 0,
        #[ToolArgument('Staff hours added, or taken away when negative.')]
        int $staffHours = 0,
        #[ToolArgument('Days added, or taken away when negative.')]
        int $days = 0,
        #[ToolArgument('True when the change is none of guests added, tables, staff hours or days.')]
        bool $other = false,
    ): array {
        return $this->budgetAssistant->costChange($this->toolReach->event($scope, $eventId), $guests, $tables, $staffHours, $days, $other);
    }

    #[ToolContext(AssistantContext::Budget)]
    #[AssistantTool(
        name: 'propose_budget_lines',
        description: 'Proposes cost lines for the event’s budget, for the organiser to accept or discard one by one; nothing is added until they accept. Each line has a name, a category (catering, venue, flowers, photography, music, transport, staffing, hire or other), a basis (per_head, per_table, per_day or fixed; staff time is costed by staff rates and catering from the menu as guests chose it, and neither is ever proposed) and a rate for one unit of its basis as a plain decimal in the event’s currency. Where the event’s past budgets hold a line of the same category, basis and name, its rate comes from them, whatever rate is sent.',
        access: ToolAccess::Propose,
        permission: Permission::BudgetManage,
        proposes: [
            'name' => ProposalField::Text,
            'category' => ProposalField::Text,
            'basis' => ProposalField::Text,
            'rate' => ProposalField::Text,
            'source' => ProposalField::Text,
            'events' => ProposalField::Number,
            'fromEvent' => ProposalField::Text,
            'low' => ProposalField::Text,
            'high' => ProposalField::Text,
        ],
    )]
    public function proposeLines(
        ToolScope $scope,
        #[ToolArgument('The event’s id.')]
        Uuid $eventId,
        #[ToolArgument('A JSON list of lines, each {"name": …, "category": …, "basis": …, "rate": "51.50"}.')]
        string $lines,
    ): Proposal {
        return $this->budgetAssistant->proposeLines($this->toolReach->event($scope, $eventId), $scope->user, $lines);
    }
}
