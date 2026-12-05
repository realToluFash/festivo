<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow\Cue;

use App\Domain\RunOfShow\Cue\Texts\CueTexts;
use App\Domain\RunOfShow\EventDay;
use App\Domain\RunOfShow\ExpectedStarts;
use App\Entity\EventLink;
use App\Entity\ScheduleItem;
use App\Enum\EventPhase;
use App\Repository\ScheduleItemRepository;
use DateTimeImmutable;
use DateTimeZone;
use Psl\Iter;
use Psl\Vec;
use Psr\Clock\ClockInterface;

/**
 * What an owner's cue link shows (sc-3896): their own items not done and not skipped, each a title, place, note and expected start rounded down to 5 minutes, as the room screen rounds it. Never another owner's item, a guest, lateness, or a planned time beside an expected one.
 */
final readonly class CuePage
{
    public function __construct(
        private ScheduleItemRepository $scheduleItemRepository,
        private CueTexts $cueTexts,
        private ClockInterface $clock,
    ) {
    }

    /**
     * @param bool $preview a member's Preview as: the Text me card is drawn off, with no number (sc-14611)
     *
     * @return array<string, mixed>
     */
    public function of(EventLink $link, bool $preview = false): array
    {
        $now = $this->clock->now();
        $event = $link->getEvent();
        $zone = new DateTimeZone($event->getTimeZone());
        $heard = ['at' => $now->setTimezone($zone)->format(\DATE_ATOM)];
        $items = $this->scheduleItemRepository->findOnEvent($event);
        $theirs = Vec\filter($items, static fn (ScheduleItem $item): bool => OwnerName::owns($item, $link->getKey()));
        $name = OwnerName::namesOn($theirs)[$link->getKey()] ?? null;

        if (null !== $link->getReplacedAt() || null === $name) {
            return ['kind' => 'gone'] + $heard;
        }

        $named = ['name' => $name, 'locale' => $event->getOrganisation()->getLocale()] + $heard;
        $phase = EventPhase::of($event->getStatus(), $event->getStartsAt(), $event->getEndsAt(), $now);

        if (EventPhase::Finished === $phase) {
            return ['kind' => 'ended'] + $named;
        }

        $named = ['eventId' => $event->getId()->toRfc4122()] + $named;
        $starts = EventPhase::HappeningNow === $phase ? ExpectedStarts::of($items, $now, $zone) : [];
        $today = EventDay::of(new DateTimeImmutable($now->setTimezone($zone)->format('Y-m-d H:i'), new DateTimeZone('UTC')));
        $expected = static fn (ScheduleItem $item): DateTimeImmutable => ExpectedStarts::roundedDown($starts[$item->getId()->toRfc4122()] ?? ExpectedStarts::planned($item, $zone), $zone);
        $running = static fn (ScheduleItem $item): bool => null !== $item->getStartedAt();
        $ahead = Vec\sort(
            Vec\filter($theirs, static fn (ScheduleItem $item): bool => !$item->isSkipped() && null === $item->getEndedAt() && ($running($item) || EventDay::of($item->getStartsAt()) >= $today)),
            static fn (ScheduleItem $a, ScheduleItem $b): int => [$expected($a), $a->getStartsAt()] <=> [$expected($b), $b->getStartsAt()],
        );

        if ([] === $ahead) {
            return ['kind' => 'allDone', 'organisation' => $event->getOrganisation()->getName()] + $named;
        }

        $on = Vec\filter($ahead, $running)[0] ?? $ahead[0];
        $cue = static fn (ScheduleItem $item): array => [
            'id' => $item->getId()->toRfc4122(),
            'title' => $item->getTitle(),
            'place' => $item->getPlace(),
            'note' => $item->getNote(),
            'startsAt' => $expected($item)->format(\DATE_ATOM),
        ];

        return ['kind' => 'cues'] + $named + [
            'role' => $on->getOwnerRole(),
            'place' => $on->getPlace(),
            'left' => Iter\count($ahead),
            'on' => $cue($on),
            'later' => Vec\map(Vec\filter($ahead, static fn (ScheduleItem $item): bool => $item !== $on), $cue),
            'texts' => $preview ? CueTexts::previewState() : $this->cueTexts->state($link),
        ];
    }
}
