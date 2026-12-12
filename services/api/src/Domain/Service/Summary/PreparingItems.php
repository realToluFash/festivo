<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Service\ServiceRules;
use App\Enum\ItemState;
use App\Enum\OwedReason;
use App\Enum\PlateStage;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/**
 * A course's items marked Preparing, and who they held (sc-4029).
 *
 * @phpstan-type Preparing array{times: int, longest: float, held: int}
 */
final readonly class PreparingItems
{
    /** @return array<string, Preparing> by item key; a new ready time is not another time, and one never marked Ready ends when service was over */
    public static function of(ServiceReplay $replay, string $course): array
    {
        $held = self::held($replay, $course);
        $figures = [];

        foreach ($replay->items[$course] ?? [] as $key => $spans) {
            $preparing = Vec\filter($spans, static fn (Span $span): bool => ItemState::Preparing === $span->was);

            if ([] !== $preparing) {
                $figures[$key] = [
                    'times' => Iter\count($preparing),
                    'longest' => Waits::longest(Vec\map($preparing, static fn (Span $span): float => Waits::between($span->from ?? $replay->over, $span->until ?? $replay->over))) ?? 0.0,
                    'held' => Iter\count($held[$key] ?? []),
                ];
            }
        }

        return $figures;
    }

    /** @return array<string, array<string, true>> guest ids by the item each was held on */
    private static function held(ServiceReplay $replay, string $course): array
    {
        $changes = $replay->itemChanges($course);
        $held = [];

        foreach ($replay->plates as $spans) {
            if ($spans[0]->was->course !== $course) {
                continue;
            }

            foreach ($spans as $span) {
                $plate = $span->was;

                if (PlateStage::ToServe !== $plate->stage || $plate->onTray) {
                    continue;
                }

                foreach (Vec\filter_nulls([$span->from, ...Vec\filter($changes, $span->holdsAt(...))]) as $at) {
                    $states = $replay->statesAt($course, $at);

                    foreach (self::holding($plate, $states) as $key) {
                        $held[$key][$plate->guest] = true;
                    }
                }
            }
        }

        return $held;
    }

    /**
     * @param array<string, ItemState> $states
     *
     * @return list<string>
     */
    private static function holding(PlateMoment $plate, array $states): array
    {
        $isHeld = OwedReason::ToFollow === $plate->owedReason
            || ($plate->isOrder && null === $plate->owedReason && ServiceRules::holds($plate->stage, $plate->choice, $plate->items, $states));

        return $isHeld ? Vec\keys(Dict\filter(Dict\from_keys(Vec\map($plate->items, static fn (array $item): string => $item['key']), static fn (string $key): ItemState => $states[$key] ?? ItemState::Ready), static fn (ItemState $state): bool => ItemState::Preparing === $state)) : [];
    }
}
