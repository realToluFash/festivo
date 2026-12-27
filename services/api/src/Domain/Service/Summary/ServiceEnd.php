<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Service\ServicePhases;
use App\Entity\Event;
use App\Entity\ServiceRun;
use App\Enum\ServicePhase;
use App\Repository\MenuCourseRepository;
use App\Repository\ServiceFiringRepository;
use App\Repository\ServiceRunRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/** When an event's service ended (sc-4029): End service, or the event finishing while it was on. An event that finished with no service had none to end. */
final readonly class ServiceEnd
{
    public function __construct(
        private ServiceRunRepository $serviceRunRepository,
        private ServiceFiringRepository $serviceFiringRepository,
        private MenuCourseRepository $menuCourseRepository,
        private ClockInterface $clock,
    ) {
    }

    /** @return ?array{run: ServiceRun, at: DateTimeImmutable} */
    public function of(Event $event): ?array
    {
        $run = $this->serviceRunRepository->findOneOf($event);

        if (null === $run || ServicePhase::Ended !== ServicePhases::ofRun($event, $run, $this->clock->now())) {
            return null;
        }

        return ['run' => $run, 'at' => self::at($run->getEndedAt(), $event->getEndedAt() ?? $event->getEndsAt())];
    }

    /** The earlier of the two: an event's end still ahead of End service never moves it. */
    public static function at(?DateTimeImmutable $serviceEnded, DateTimeImmutable $eventEnded): DateTimeImmutable
    {
        return null !== $serviceEnded && $serviceEnded < $eventEnded ? $serviceEnded : $eventEnded;
    }

    /** @return ?array{at: string, fired: int, courses: int} what the Overview row says */
    public function line(Event $event): ?array
    {
        $end = $this->of($event);

        if (null === $end) {
            return null;
        }

        $fired = $this->serviceFiringRepository->firstFiredOn($event);

        return [
            'at' => $end['at']->setTimezone(new DateTimeZone($event->getTimeZone()))->format(\DATE_ATOM),
            'fired' => Iter\count(Vec\keys($fired)),
            'courses' => Iter\count($this->menuCourseRepository->findOnEvent($event)),
        ];
    }
}
