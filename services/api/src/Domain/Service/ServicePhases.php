<?php

declare(strict_types=1);

namespace App\Domain\Service;

use App\Entity\Event;
use App\Entity\ServiceRun;
use App\Enum\EventPhase;
use App\Enum\ServicePhase;
use App\Repository\ServiceRunRepository;
use DateTimeImmutable;
use Psl\Vec;

/** Service is on from Start service until End service or the event is Finished, and a pause leaves it as it was (sc-4009). */
final readonly class ServicePhases
{
    public function __construct(
        private ServiceRunRepository $serviceRunRepository,
    ) {
    }

    public function of(Event $event, DateTimeImmutable $now): ServicePhase
    {
        return self::ofRun($event, $this->serviceRunRepository->findOneOf($event), $now);
    }

    public static function ofRun(Event $event, ?ServiceRun $run, DateTimeImmutable $now): ServicePhase
    {
        return match (true) {
            null !== $run?->getEndedAt(), self::finished($event, $now) => ServicePhase::Ended,
            null === $run => ServicePhase::NotStarted,
            default => ServicePhase::On,
        };
    }

    /** @return list<Event> */
    public function on(DateTimeImmutable $now): array
    {
        return Vec\filter($this->serviceRunRepository->findEventsOnBy($now), static fn (Event $event): bool => !self::finished($event, $now));
    }

    private static function finished(Event $event, DateTimeImmutable $now): bool
    {
        return EventPhase::Finished === EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now);
    }
}
