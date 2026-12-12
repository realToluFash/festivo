<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue;

use App\Domain\RunOfShow\EventDay;
use App\Domain\RunOfShow\ExpectedStarts;
use App\Entity\EventLink;
use App\Entity\ScheduleItem;
use App\Enum\EventPhase;
use App\Repository\ScheduleItemRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Vec;

/** An owner's items still to come or running, each with its expected start unrounded (sc-1404): what a text before a cue is timed by (sc-14611), where the cue page shows it rounded down. */
final readonly class OwnerCues
{
    public function __construct(
        private ScheduleItemRepository $scheduleItemRepository,
    ) {
    }

    /** @return list<array{item: ScheduleItem, startsAt: DateTimeImmutable, running: bool}> by expected start */
    public function of(EventLink $link, DateTimeImmutable $now): array
    {
        $event = $link->getEvent();
        $zone = new DateTimeZone($event->getTimeZone());
        $items = $this->scheduleItemRepository->findOnEvent($event);
        $phase = EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now);

        if (EventPhase::Finished === $phase || null !== $link->getReplacedAt()) {
            return [];
        }

        $starts = EventPhase::HappeningNow === $phase ? ExpectedStarts::of($items, $now, $zone) : [];
        $today = EventDay::of(new DateTimeImmutable($now->setTimezone($zone)->format('Y-m-d H:i'), new DateTimeZone('UTC')));
        $cues = [];

        foreach ($items as $item) {
            $running = null !== $item->getStartedAt();

            if (!OwnerName::owns($item, $link->getKey()) || $item->isSkipped() || null !== $item->getEndedAt() || (!$running && EventDay::of($item->getStartsAt()) < $today)) {
                continue;
            }

            $cues[] = ['item' => $item, 'startsAt' => $starts[$item->getId()->toRfc4122()] ?? ExpectedStarts::planned($item, $zone), 'running' => $running];
        }

        return Vec\sort($cues, static fn (array $a, array $b): int => [$a['startsAt'], $a['item']->getStartsAt()] <=> [$b['startsAt'], $b['item']->getStartsAt()]);
    }

    /**
     * Not yet started, and more than the lead away: the cues a text would still go for.
     *
     * @param list<array{item: ScheduleItem, startsAt: DateTimeImmutable, running: bool}> $cues
     *
     * @return list<ScheduleItem>
     */
    public static function textable(array $cues, DateTimeImmutable $now, int $leadMinutes): array
    {
        $by = $now->modify('+' . $leadMinutes . ' minutes');

        return Vec\map(
            Vec\filter($cues, static fn (array $cue): bool => !$cue['running'] && $cue['startsAt'] > $by),
            static fn (array $cue): ScheduleItem => $cue['item'],
        );
    }
}
