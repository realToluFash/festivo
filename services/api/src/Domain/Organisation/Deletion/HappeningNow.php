<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Deletion;

use App\Entity\Event;
use App\Entity\Organisation;
use App\Enum\EventPhase;
use App\Repository\EventRepository;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** Which of an organisation's events is Happening now, for what support may not stop under it without saying the risk cannot wait (sc-156089, sc-156159). */
final readonly class HappeningNow
{
    public function __construct(
        private EventRepository $eventRepository,
        private ClockInterface $clock,
    ) {
    }

    /** The last of them to end, so the time given is when none is left. */
    public function lastIn(Organisation $organisation): ?Event
    {
        $now = $this->clock->now();

        return Iter\last(Vec\sort(
            Vec\filter(
                $this->eventRepository->findUnderwayIn($organisation->getId(), $now),
                static fn (Event $event): bool => EventPhase::HappeningNow === EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now),
            ),
            static fn (Event $a, Event $b): int => $a->getEndsAt() <=> $b->getEndsAt(),
        ));
    }
}
