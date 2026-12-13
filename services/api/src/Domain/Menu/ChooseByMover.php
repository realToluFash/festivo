<?php

declare(strict_types=1);

namespace App\Domain\Menu;

use App\Audit\Auditor;
use App\Domain\Event\Interfaces\EventStartMovedInterface;
use App\Domain\Menu\Model\PicksClose;
use App\Entity\Event;
use App\Entity\User;
use App\Enum\Actor;
use App\Repository\MenuCourseRepository;
use DateInterval;
use DateTimeImmutable;
use DateTimeZone;
use Psr\Clock\ClockInterface;

/** A choose-by date the new start reaches becomes the day before it, as Reply by does; one whose picks have closed stays (sc-165832). */
final readonly class ChooseByMover implements EventStartMovedInterface
{
    public function __construct(
        private MenuCourseRepository $menuCourseRepository,
        private Auditor $auditor,
        private ClockInterface $clock,
    ) {
    }

    public function startMoved(Event $event, User $by): void
    {
        $startDay = $event->getStartsAt()->setTimezone(new DateTimeZone($event->getTimeZone()))->format('Y-m-d');
        $dayBefore = new DateTimeImmutable($startDay, new DateTimeZone('UTC'))->sub(new DateInterval('P1D'));
        $now = $this->clock->now();

        foreach ($this->menuCourseRepository->findOnEvent($event) as $course) {
            $was = $course->getChooseBy()?->format('Y-m-d');

            if (null === $was || $was < $startDay || PicksClose::of($event, $course)->passedAt($now)) {
                continue;
            }

            $course->moveChooseBy($dayBefore);
            $this->auditor->record(MenuEditor::COURSE_CHANGED, 'MenuCourse', $course->getId(), Actor::User, $by->getId(), $by->getName(), ['chooseBy' => [$was, $dayBefore->format('Y-m-d')]]);
        }
    }
}
