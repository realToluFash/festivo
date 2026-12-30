<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Entity\MenuCourse;
use App\Enum\OwedReason;
use App\Enum\SentBackReason;
use DateTimeImmutable;
use Psl\Iter;
use Psl\Vec;

/**
 * Each course's times and waits, what came back, and what its kitchen held (sc-4029).
 *
 * @phpstan-type Named array{id: string, name: string}
 * @phpstan-type CourseRow array{id: string, name: string, firedAt: ?string, firstServedAt: ?string, lastServedAt: ?string, served: int, due: int, medianWait: ?float, longestWait: ?float, tablesBehind: int}
 * @phpstan-type SentBackRow array{course: Named, bringAfter: int, toFollow: int, wrongDish: int, notRight: int, dropped: int, allergyConcern: int}
 * @phpstan-type KitchenRow array{course: Named, items: list<array{name: ?string, station: string, times: int, longest: float, held: int}>}
 */
final readonly class CourseCards
{
    /** @return CourseRow */
    public static function course(MenuCourse $course, Night $night): array
    {
        $id = $course->getId()->toRfc4122();
        $fired = $night->fired[$id] ?? null;
        $due = Vec\filter($night->orders, static fn (PlateMoment $plate): bool => $plate->course === $id);
        $served = Vec\filter($due, static fn (PlateMoment $plate): bool => $plate->isServed());
        $waits = Vec\filter_nulls(Vec\map($served, static fn (PlateMoment $plate): ?float => $plate->wait()));
        $servedAt = Vec\sort(Vec\map(Vec\filter_nulls(Vec\map($served, static fn (PlateMoment $plate): ?array => $plate->served())), static fn (array $step): DateTimeImmutable => new DateTimeImmutable($step['at'])));
        $first = Iter\first($servedAt);
        $last = Iter\last($servedAt);

        return [
            ...self::named($course),
            'firedAt' => null === $fired ? null : $night->time($fired),
            'firstServedAt' => null === $first ? null : $night->time($first),
            'lastServedAt' => null === $last ? null : $night->time($last),
            'served' => Iter\count($served),
            'due' => Iter\count($due),
            'medianWait' => Waits::median($waits),
            'longestWait' => Waits::longest($waits),
            'tablesBehind' => TablesBehind::count($night->replay, $id),
        ];
    }

    /** @return SentBackRow a plate once for each time it was owed, one later taken off the guest too */
    public static function owed(MenuCourse $course, ServiceReplay $replay): array
    {
        $theirs = Vec\filter(Vec\values($replay->plates), static fn (array $spans): bool => $spans[0]->was->course === $course->getId()->toRfc4122());
        $first = Vec\map($theirs, static fn (array $spans): ?OwedReason => $spans[0]->was->owedReason);
        $sentBack = Vec\flat_map($theirs, static fn (array $spans): array => Vec\map(Iter\last($spans)->was->sentBack, static fn (array $one): string => $one['reason']));
        $owed = static fn (OwedReason $reason): int => Iter\count(Vec\filter($first, static fn (?OwedReason $one): bool => $one === $reason));
        $back = static fn (SentBackReason $reason): int => Iter\count(Vec\filter($sentBack, static fn (string $one): bool => $one === $reason->value));

        return [
            'course' => self::named($course),
            'bringAfter' => $owed(OwedReason::BringAfter),
            'toFollow' => $owed(OwedReason::ToFollow),
            'wrongDish' => $back(SentBackReason::WrongDish),
            'notRight' => $back(SentBackReason::NotRight),
            'dropped' => $back(SentBackReason::Dropped),
            'allergyConcern' => $back(SentBackReason::AllergyConcern),
        ];
    }

    /** @return KitchenRow by station in the walking order, then in the menu's order */
    public static function kitchen(MenuCourse $course, Night $night): array
    {
        $rows = Vec\map_with_key(
            PreparingItems::of($night->replay, $course->getId()->toRfc4122()),
            static function (int|string $key, array $figures) use ($course, $night): array {
                $item = $night->menu->item($course, (string) $key);

                return ['order' => [$item['walk'], $item['menu']], 'row' => ['name' => $item['name'], 'station' => $item['station'], ...$figures]];
            },
        );

        return ['course' => self::named($course), 'items' => Vec\map(Vec\sort_by($rows, static fn (array $one): array => $one['order']), static fn (array $one): array => $one['row'])];
    }

    /** @return Named */
    private static function named(MenuCourse $course): array
    {
        return ['id' => $course->getId()->toRfc4122(), 'name' => $course->getName()];
    }
}
