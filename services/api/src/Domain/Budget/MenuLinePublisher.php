<?php

declare(strict_types=1);

namespace App\Domain\Budget;

use App\Domain\Menu\Interfaces\MenuChangedInterface;
use App\Entity\Event;
use App\Enum\CostBasis;
use App\Repository\BudgetLineRepository;

/** Publishes a budget holding a From the menu line again once the menu it is costed from changes (sc-163895). */
final readonly class MenuLinePublisher implements MenuChangedInterface
{
    public function __construct(
        private BudgetLineRepository $budgetLineRepository,
        private BudgetPublisher $budgetPublisher,
    ) {
    }

    public function menuChanged(Event $event): void
    {
        if (null !== $this->budgetLineRepository->findOnlyLine($event, CostBasis::FromMenu)) {
            $this->budgetPublisher->publish($event);
        }
    }
}
