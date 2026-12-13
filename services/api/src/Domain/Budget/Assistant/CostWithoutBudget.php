<?php

declare(strict_types=1);

namespace App\Domain\Budget\Assistant;

use App\AI\Interfaces\CostWithoutBudgetInterface;
use App\AI\Tool\Tool;
use App\AI\Tool\ToolRegistry;
use App\Enum\AssistantContext;
use App\Enum\PromptSection;
use Psl\Iter;
use Symfony\Contracts\Translation\TranslatorInterface;

/** The answer to a cost question asked in an area that costs changes, by somebody who may not read the event's budget (sc-108, Permission and cost). */
final readonly class CostWithoutBudget implements CostWithoutBudgetInterface
{
    public function __construct(
        private ToolRegistry $toolRegistry,
        private TranslatorInterface $translator,
    ) {
    }

    public function section(AssistantContext $context, array $offered, string $locale): ?string
    {
        $costing = $this->toolRegistry->named(BudgetLookup::COST_CHANGE);

        if (null === $costing || !$costing->isIn($context) || Iter\any($offered, static fn (Tool $tool): bool => BudgetLookup::COST_CHANGE === $tool->name())) {
            return null;
        }

        return PromptSection::CostWithoutBudget->filled(['answer' => $this->translator->trans('assistant.cost_no_read', [], null, $locale)]);
    }
}
