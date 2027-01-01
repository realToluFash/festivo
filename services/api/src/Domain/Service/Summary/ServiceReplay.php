<?php

declare(strict_types=1);

namespace App\Domain\Service\Summary;

use App\Domain\Service\RunOuts;
use App\Entity\ServiceItem;
use App\Entity\ServicePlate;
use App\Entity\ServiceStep;
use App\Enum\ItemState;
use DateTimeImmutable;
use Psl\Dict;
use Psl\Iter;
use Psl\Vec;

/** A service played back from its steps (sc-4029): a step undone never happened, and one made after service ended counts like any other. */
final readonly class ServiceReplay
{
    /**
     * @param array<string, non-empty-list<Span<PlateMoment>>>    $plates by plate id
     * @param array<string, array<string, list<Span<ItemState>>>> $items  by course id, then item key
     * @param DateTimeImmutable                                   $over   when service ended, or its last step if that came later
     */
    private function __construct(
        public array $plates,
        public array $items,
        public DateTimeImmutable $over,
        public DateTimeImmutable $readAt,
    ) {
    }

    /**
     * @param list<ServiceStep>  $steps  the event's, in the order made
     * @param list<ServicePlate> $plates as they stand now
     * @param list<ServiceItem>  $items  as they stand now
     */
    public static function of(array $steps, array $plates, array $items, DateTimeImmutable $ended, DateTimeImmutable $readAt): self
    {
        $steps = Vec\filter($steps, static fn (ServiceStep $step): bool => !$step->isUndone());
        $found = ['plates' => [], 'items' => []];
        $lastStep = [];

        foreach ($steps as $step) {
            foreach ($step->getBefore()['plates'] as $id => $snapshot) {
                $found['plates'][$id][] = ['at' => $step->getAt(), 'was' => $snapshot];
                $lastStep[$id] = $step->getKind();
            }

            foreach ($step->getBefore()['items'] as $id => $snapshot) {
                $found['items'][$id][] = ['at' => $step->getAt(), 'was' => $snapshot];
            }
        }

        $standing = Dict\from_entries(Vec\map($plates, static fn (ServicePlate $plate): array => [$plate->getId()->toRfc4122(), $plate]));
        $byPlate = [];

        // A run-out served without its item takes away an owed plate left empty: it was still owed.
        $removed = Vec\filter(Vec\keys($found['plates']), static fn (string $id): bool => !isset($standing[$id]) && Iter\contains(RunOuts::STEPS, $lastStep[$id]));

        foreach ([...Vec\keys($standing), ...$removed] as $id) {
            $plate = $standing[$id] ?? null;
            $spans = PlateSpans::of($found['plates'][$id] ?? [], $plate);

            if ([] !== $spans) {
                $byPlate[$id] = $spans;
            }
        }

        $byItem = [];

        foreach ($items as $item) {
            $byItem[$item->getCourse()->getId()->toRfc4122()][$item->getItemKey()] = ItemSpans::of($found['items'][$item->getId()->toRfc4122()] ?? [], $item, $steps);
        }

        $last = Iter\last($steps)?->getAt();

        return new self($byPlate, $byItem, null !== $last && $last > $ended ? $last : $ended, $readAt);
    }

    /** @return list<PlateMoment> every plate as it last stood */
    public function lastStanding(): array
    {
        return Vec\map(Vec\values($this->plates), static fn (array $spans): PlateMoment => Iter\last($spans)->was);
    }

    /** @return array<string, ItemState> the course's items at a moment; one not there is Ready */
    public function statesAt(string $course, DateTimeImmutable $at): array
    {
        return Dict\filter_nulls(Dict\map($this->items[$course] ?? [], static fn (array $spans): ?ItemState => Iter\search($spans, static fn (Span $span): bool => $span->holdsAt($at))?->was));
    }

    /** @return list<DateTimeImmutable> each moment an item of the course changed */
    public function itemChanges(string $course): array
    {
        return Vec\filter_nulls(Vec\flat_map(Vec\values($this->items[$course] ?? []), static fn (array $spans): array => Vec\map($spans, static fn (Span $span): ?DateTimeImmutable => $span->from)));
    }
}
