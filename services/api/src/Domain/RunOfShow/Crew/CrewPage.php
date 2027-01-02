<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Crew;

use App\Domain\RunOfShow\EventDay;
use App\Domain\RunOfShow\ExpectedStarts;
use App\Entity\EventLink;
use App\Entity\ScheduleItem;
use App\Enum\EventPhase;
use App\Repository\ScheduleItemRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/**
 * What the crew link shows (sc-212706): every item of the schedule, in time order across places, a list for each event day. Before the event its planned start; from then on the cue page's expected one, rounded down to 5 minutes. Never an owner's name, a note, a guest or lateness, and never whether an item is hidden from guests.
 */
final readonly class CrewPage
{
    public function __construct(
        private ScheduleItemRepository $scheduleItemRepository,
        private ClockInterface $clock,
    ) {
    }

    /** @return array<string, mixed> */
    public function of(EventLink $link): array
    {
        $now = $this->clock->now();
        $event = $link->getEvent();
        $phase = EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now);

        if (null !== $link->getReplacedAt() || EventPhase::Finished === $phase) {
            return ['kind' => 'gone'];
        }

        $zone = new DateTimeZone($event->getTimeZone());
        $begun = $now >= $event->getStartsAt();
        $items = $this->scheduleItemRepository->findOnEvent($event);
        $starts = EventPhase::HappeningNow === $phase ? ExpectedStarts::of($items, $now, $zone) : [];
        $start = static fn (ScheduleItem $item): DateTimeImmutable => $starts[$item->getId()->toRfc4122()] ?? ExpectedStarts::planned($item, $zone);
        // On the start before it is rounded, so 19:21 stays ahead of 19:24 though both read 19:20.
        $ordered = Vec\sort($items, static fn (ScheduleItem $a, ScheduleItem $b): int => $start($a) <=> $start($b));
        $days = Dict\sort_by_key(Dict\group_by($ordered, static fn (ScheduleItem $item): string => EventDay::of($item->getStartsAt())));
        $today = EventDay::of(new DateTimeImmutable($now->setTimezone($zone)->format('Y-m-d H:i'), new DateTimeZone('UTC')));

        return [
            'kind' => 'order',
            'eventId' => $event->getId()->toRfc4122(),
            'locale' => $event->getOrganisation()->getLocale(),
            'at' => $now->setTimezone($zone)->format(\DATE_ATOM),
            'opensAt' => $begun && Iter\count($days) > 1 && isset($days[$today]) ? $today : null,
            'days' => Vec\map_with_key($days, static fn (string $day, array $onDay): array => [
                'day' => $day,
                'items' => Vec\map($onDay, static fn (ScheduleItem $item): array => [
                    'id' => $item->getId()->toRfc4122(),
                    'title' => $item->getTitle(),
                    'place' => $item->getPlace(),
                    'role' => $item->getOwnerRole(),
                    'lengthMinutes' => $item->getLengthMinutes(),
                    'startsAt' => ($begun ? ExpectedStarts::roundedDown($start($item), $zone) : $start($item)->setTimezone($zone))->format(\DATE_ATOM),
                    'state' => self::state($item),
                ]),
            ]),
        ];
    }

    private static function state(ScheduleItem $item): string
    {
        return match (true) {
            $item->isSkipped() => 'skipped',
            null !== $item->getEndedAt() => 'done',
            null !== $item->getStartedAt() => 'now',
            default => 'ahead',
        };
    }
}
