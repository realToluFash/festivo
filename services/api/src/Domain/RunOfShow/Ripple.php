<?php

declare(strict_types=1);

namespace App\Domain\RunOfShow;

use App\Domain\RunOfShow\Model\MovePlace;
use App\Entity\ScheduleItem;
use DateTimeImmutable;
use Psl\Iter;
use Psl\Vec;

/** Move on one track (sc-3894): the places an item may go, and the planned starts a place changes. A track is in running order, as the schedule lists it. */
final class Ripple
{
    public static function started(ScheduleItem $item): bool
    {
        return null !== $item->getStartedAt() || $item->isSkipped();
    }

    /** @param list<ScheduleItem> $track @return list<MovePlace> none for an item an out-of-order start passed over: every place would ripple through the started item; never one where nothing would change */
    public static function places(array $track, ScheduleItem $moved): array
    {
        $at = self::indexOfId($track, self::id($moved));

        if (null === $at || self::started($moved)) {
            return [];
        }

        $last = self::lastStarted($track);

        if ($at < $last) {
            $places = [];
        } else {
            $final = Iter\count($track) - 1;
            $places = -1 === $last && 0 !== $at ? [MovePlace::start()] : [];

            foreach ($track as $k => $item) {
                if ($k >= $last && $k !== $at && $k !== $at - 1 && $k !== $final) {
                    $places[] = MovePlace::after(self::id($item));
                }
            }

            if ($at !== $final) {
                $places[] = MovePlace::end();
            }
        }

        return Vec\filter($places, static fn (MovePlace $place): bool => [] !== self::changes($track, $moved, $place));
    }

    /** @param list<ScheduleItem> $track @return array<string, DateTimeImmutable> each changed planned start, by item id */
    public static function changes(array $track, ScheduleItem $moved, MovePlace $place): array
    {
        $at = self::indexOfId($track, self::id($moved)) ?? 0;
        $to = match ($place->to) {
            MovePlace::START => -1,
            MovePlace::END => Iter\count($track) - 1,
            default => self::indexOfId($track, $place->after) ?? $at,
        };
        $by = $moved->getLengthMinutes() ?? 0;
        $next = [];

        if ($to > $at) {
            foreach ($track as $k => $item) {
                if ($k > $at && $k <= $to && !$item->isFixedTime()) {
                    $next[self::id($item)] = self::shifted($item->getStartsAt(), -$by);
                }
            }

            $before = $track[$to];
            $next[self::id($moved)] = self::endOf($before, $next[self::id($before)] ?? $before->getStartsAt());
        } else {
            foreach ($track as $k => $item) {
                if ($k > $to && $k < $at && !$item->isFixedTime()) {
                    $next[self::id($item)] = self::shifted($item->getStartsAt(), $by);
                }
            }

            $before = $track[$to] ?? null;
            $next[self::id($moved)] = null === $before ? $track[0]->getStartsAt() : self::endOf($before, $before->getStartsAt());
        }

        $changed = [];

        foreach ($track as $item) {
            $start = $next[self::id($item)] ?? null;

            if (null !== $start && $start->format('Y-m-d H:i') !== $item->getStartsAt()->format('Y-m-d H:i')) {
                $changed[self::id($item)] = $start;
            }
        }

        return $changed;
    }

    /** @param list<ScheduleItem> $track */
    private static function indexOfId(array $track, ?string $id): ?int
    {
        foreach ($track as $k => $one) {
            if (self::id($one) === $id) {
                return $k;
            }
        }

        return null;
    }

    /** @param list<ScheduleItem> $track */
    private static function lastStarted(array $track): int
    {
        $last = -1;

        foreach ($track as $k => $item) {
            if (self::started($item)) {
                $last = $k;
            }
        }

        return $last;
    }

    private static function endOf(ScheduleItem $item, DateTimeImmutable $start): DateTimeImmutable
    {
        return self::shifted($start, $item->getLengthMinutes() ?? 0);
    }

    private static function shifted(DateTimeImmutable $start, int $minutes): DateTimeImmutable
    {
        return 0 === $minutes ? $start : $start->modify(($minutes > 0 ? '+' : '') . $minutes . ' minutes');
    }

    private static function id(ScheduleItem $item): string
    {
        return $item->getId()->toRfc4122();
    }
}
