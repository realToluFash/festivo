<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Assistant;

use App\Entity\Event;
use App\Entity\ScheduleItem;
use App\Repository\ScheduleItemRepository;

/** An event's items for the assistant, read only once ToolReach has reached the event (sc-3995). */
final readonly class ScheduleItems
{
    public function __construct(
        private ScheduleItemRepository $scheduleItemRepository,
    ) {
    }

    /** @return list<ScheduleItem> in the schedule's order */
    public function onEvent(Event $event): array
    {
        return $this->scheduleItemRepository->findOnEvent($event);
    }
}
