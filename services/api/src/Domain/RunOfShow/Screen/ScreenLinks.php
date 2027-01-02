<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Screen;

use App\Domain\RunOfShow\EventLinks;
use App\Entity\Event;
use App\Entity\EventLink;
use App\Entity\ScheduleItem;
use App\Enum\LinkPurpose;
use App\Http\Exception\ApiException;
use App\Repository\ScheduleItemRepository;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** The room screen's links (sc-3897), one for each place of the event's schedule. */
final readonly class ScreenLinks
{
    public function __construct(
        private EventLinks $eventLinks,
        private ScheduleItemRepository $scheduleItemRepository,
    ) {
    }

    /**
     * Main first, then each place by its first item.
     *
     * @return list<EventLink>
     */
    public function of(Event $event): array
    {
        return $this->eventLinks->of($event, LinkPurpose::RoomScreen, $this->placesOf($event));
    }

    public function replace(Event $event, string $place): void
    {
        if (!Iter\contains($this->placesOf($event), $place)) {
            throw ApiException::notFound('access.not_found');
        }

        $this->eventLinks->replace($event, LinkPurpose::RoomScreen, $place);
    }

    /** @return list<string> */
    private function placesOf(Event $event): array
    {
        $items = Vec\sort($this->scheduleItemRepository->findOnEvent($event), static fn (ScheduleItem $a, ScheduleItem $b): int => $a->getStartsAt() <=> $b->getStartsAt());
        $named = Vec\filter(Vec\map($items, static fn (ScheduleItem $item): string => $item->getPlace() ?? ''), static fn (string $place): bool => '' !== $place);

        return ['', ...Vec\values(Dict\unique($named))];
    }
}
