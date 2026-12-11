<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Domain\RunOfShow\Interfaces\ScheduleRanInterface;
use App\Entity\Event;
use App\Enum\RealtimeTopic;
use App\Realtime\RealtimePublisher;
use App\Repository\ServiceRunRepository;

/** The room sent again after the run of show moves, since "{item} has started. Fire {course}?" is read from it (sc-4009). */
final readonly class ServiceRoomPublisher implements ScheduleRanInterface
{
    public function __construct(
        private ServiceRoom $serviceRoom,
        private RealtimePublisher $realtimePublisher,
        private ServiceRunRepository $serviceRunRepository,
    ) {
    }

    public function ran(Event $event): void
    {
        if (null === $this->serviceRunRepository->findOneOf($event)) {
            return;
        }

        $this->realtimePublisher->publish(RealtimeTopic::EventService, $event->getId()->toRfc4122(), ['type' => 'room', 'room' => $this->serviceRoom->of($event)]);
    }
}
