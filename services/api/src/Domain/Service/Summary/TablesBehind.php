<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Service\RoomWaits;
use App\Domain\Service\ServiceRules;
use App\Enum\ItemState;
use App\Enum\PlateStage;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** Whether a table was ever Behind in a course, by RoomWaits' rule at every moment it could have turned (sc-4026, sc-4029). */
final readonly class TablesBehind
{
    public static function count(ServiceReplay $replay, string $course): int
    {
        $tables = Dict\group_by(
            Vec\filter(Vec\values($replay->plates), static fn (array $spans): bool => $spans[0]->was->course === $course),
            static fn (array $spans): string => $spans[0]->was->table,
        );

        return Iter\count(Vec\filter(Vec\values($tables), static fn (array $plates): bool => self::wasBehind($replay, $course, $plates)));
    }

    /** @param list<non-empty-list<Span<PlateMoment>>> $plates one table's, of the course */
    private static function wasBehind(ServiceReplay $replay, string $course, array $plates): bool
    {
        $moments = $replay->itemChanges($course);

        foreach (Vec\flatten($plates) as $span) {
            $moments[] = $span->from;
            $moments[] = self::lateAt($span->was);
        }

        return Iter\any(
            Vec\filter_nulls($moments),
            static fn (DateTimeImmutable $at): bool => $at <= $replay->readAt && self::isBehind($plates, $at, $replay->statesAt($course, $at)),
        );
    }

    /**
     * @param list<non-empty-list<Span<PlateMoment>>> $plates
     * @param array<string, ItemState>                $states
     */
    private static function isBehind(array $plates, DateTimeImmutable $at, array $states): bool
    {
        $there = Vec\filter_nulls(Vec\map($plates, static fn (array $spans): ?PlateMoment => Iter\search($spans, static fn (Span $span): bool => $span->holdsAt($at))?->was));
        $waiting = Vec\filter($there, static fn (PlateMoment $plate): bool => !$plate->isServed() && !($plate->isOrder && null === $plate->owedReason && ServiceRules::holds($plate->stage, $plate->choice, $plate->items, $states)));

        return Iter\any($waiting, static fn (PlateMoment $plate): bool => self::lateAt($plate) <= $at)
            && !Iter\any($waiting, static fn (PlateMoment $plate): bool => PlateStage::OnItsWay === $plate->stage);
    }

    private static function lateAt(PlateMoment $plate): DateTimeImmutable
    {
        return $plate->madeAt->modify('+' . RoomWaits::BEHIND_MINUTES . ' minutes');
    }
}
