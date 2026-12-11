<?php

declare(strict_types=1);

namespace App\Domain\Budget;

use App\Domain\Event\Interfaces\EventAmountsInterface;
use App\Entity\Event;
use App\Repository\BudgetCeilingRepository;

/** A ceiling holds the event's currency, at 0 too (sc-90, "Decided, 25 Oct"); once every one is cleared, it no longer does. */
final readonly class CeilingAmounts implements EventAmountsInterface
{
    public function __construct(
        private BudgetCeilingRepository $budgetCeilingRepository,
    ) {
    }

    public function anyRecordedFor(Event $event): bool
    {
        return $this->budgetCeilingRepository->anyOnEvent($event);
    }

    public function currencyChanged(Event $event): void
    {
    }
}
