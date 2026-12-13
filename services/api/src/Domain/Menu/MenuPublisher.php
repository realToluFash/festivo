<?php

declare(strict_types=1);

namespace App\Domain\Menu;

use App\Domain\Budget\BudgetPublisher;
use App\Domain\Event\Interfaces\EventDatesMovedInterface;
use App\Domain\Menu\Http\MenuSerialiser;
use App\Domain\Menu\Interfaces\MenuPublishedInterface;
use App\Entity\Event;
use App\Enum\CostBasis;
use App\Enum\RealtimeTopic;
use App\Realtime\RealtimePublisher;
use App\Repository\BudgetLineRepository;

/** Publishes an event's menu whole to its topic: after each menu change, after an event change that moves when picks close (sc-3905), and after a schedule change that moves a linked course (sc-3898). A pick or a dish's cost moves a From the menu line, so a budget holding one is published with it (sc-163895). */
final readonly class MenuPublisher implements EventDatesMovedInterface, MenuPublishedInterface
{
    public function __construct(
        private RealtimePublisher $realtimePublisher,
        private MenuSerialiser $menuSerialiser,
        private BudgetLineRepository $budgetLineRepository,
        private BudgetPublisher $budgetPublisher,
    ) {
    }

    public function published(Event $event): void
    {
        $this->realtimePublisher->publish(RealtimeTopic::EventMenu, $event->getId()->toRfc4122(), $this->menuSerialiser->menu($event));

        if (null !== $this->budgetLineRepository->findOnlyLine($event, CostBasis::FromMenu)) {
            $this->budgetPublisher->publish($event);
        }
    }

    public function datesMoved(Event $event): void
    {
        $this->published($event);
    }
}
