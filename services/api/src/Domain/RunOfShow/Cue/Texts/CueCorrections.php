<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue\Texts;

use App\Domain\RunOfShow\ExpectedStarts;
use App\Entity\Event;
use App\Enum\CueCorrection;
use App\Enum\EventPhase;
use App\Repository\CueTextRepository;
use App\Repository\ScheduleItemRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psr\Clock\ClockInterface;

/**
 * Whether an edit or a Move (sc-3893, sc-3894) puts a texted cue 10 minutes or more later than its text said, so that its one correction falls due (sc-14700). The expected starts are taken either side of the change itself, so an item running over, which moves them with no edit, never counts; nor does a change earlier.
 */
final readonly class CueCorrections
{
    public const int LATER_MINUTES = 10;

    public function __construct(
        private CueTextRepository $cueTextRepository,
        private ScheduleItemRepository $scheduleItemRepository,
        private ClockInterface $clock,
    ) {
    }

    /** @return array<string, DateTimeImmutable> by item id, for the texted cues still to start: empty when there are none */
    public function before(Event $event): array
    {
        return [] === $this->cueTextRepository->findCorrectableOn($event) ? [] : $this->starts($event);
    }

    /** @param array<string, DateTimeImmutable> $before what `before` gave ahead of the change */
    public function after(Event $event, array $before): void
    {
        if ([] === $before) {
            return;
        }

        $after = $this->starts($event);

        foreach ($this->cueTextRepository->findCorrectableOn($event) as $text) {
            $id = $text->getItem()?->getId()->toRfc4122();
            $said = $text->getSaidStartsAt();
            $was = null === $id ? null : $before[$id] ?? null;
            $now = null === $id ? null : $after[$id] ?? null;

            if (null === $said || null === $was || null === $now || $now <= $was || $now < $said->modify('+' . self::LATER_MINUTES . ' minutes')) {
                continue;
            }

            $text->correct(CueCorrection::Due);
        }
    }

    /** @return array<string, DateTimeImmutable> each item not yet started, skipped or ended, at its expected start as the cue texts are timed (OwnerCues) */
    private function starts(Event $event): array
    {
        $now = $this->clock->now();
        $zone = new DateTimeZone($event->getTimeZone());
        $items = $this->scheduleItemRepository->findOnEvent($event);
        $expected = EventPhase::HappeningNow === EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now) ? ExpectedStarts::of($items, $now, $zone) : [];
        $starts = [];

        foreach ($items as $item) {
            if (null !== $item->getStartedAt() || null !== $item->getEndedAt() || $item->isSkipped()) {
                continue;
            }

            $id = $item->getId()->toRfc4122();
            $starts[$id] = $expected[$id] ?? ExpectedStarts::planned($item, $zone);
        }

        return $starts;
    }
}
