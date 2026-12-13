<?php

declare(strict_types=1);

namespace App\Domain\Event\Assistant;

use App\AI\Interfaces\ReachedEventLoaderInterface;
use App\Entity\Event;
use App\Repository\EventRepository;
use Symfony\Component\Uid\Uuid;

final readonly class ReachedEventLoader implements ReachedEventLoaderInterface
{
    public function __construct(
        private EventRepository $eventRepository,
    ) {
    }

    public function event(Uuid $eventId): ?Event
    {
        return $this->eventRepository->find($eventId);
    }
}
