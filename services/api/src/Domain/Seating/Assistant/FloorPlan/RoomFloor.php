<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\Domain\Seating\FloorGeometry;
use App\Domain\Seating\SeatingPlanEditor;
use App\Domain\Seating\SeatingRules;
use App\Entity\Event;
use App\Entity\SeatingPlan;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingTable;
use App\Repository\SeatingFeatureRepository;
use App\Repository\SeatingPlanRepository;
use App\Repository\SeatingTableRepository;
use Psl\Iter;
use Psl\Math;
use Psl\Vec;

/** What is on the room's floor, and where a thing read off a plan goes on it: where it is drawn, or as near as the reading's own error, and never on top of what is there. */
final readonly class RoomFloor
{
    /** How far a thing may be moved from where it was read to clear another on the same plan, or a wall its chairs are drawn against: past this it is the plan that is wrong. */
    private const int MOVED_AT_MOST_CM = 100;

    private const int STEP_CM = 10;

    /** How far a table's own top may be drawn through a wall and still be read as standing inside it. */
    private const float THROUGH_WALL_CM = 15.0;

    /** A door is drawn in the wall or swinging outside it, and is an exit just inside. */
    private const float DOOR_BEYOND_WALL_CM = 200.0;

    public function __construct(
        private SeatingPlanEditor $seatingPlanEditor,
        private SeatingPlanRepository $seatingPlanRepository,
        private SeatingTableRepository $seatingTableRepository,
        private SeatingFeatureRepository $seatingFeatureRepository,
        private SeatingRules $seatingRules,
    ) {
    }

    public function plan(Event $event): ?SeatingPlan
    {
        return $this->seatingPlanRepository->findOneForEvent($event);
    }

    /** @return list<string> */
    public function tableNameKeys(SeatingPlan $plan): array
    {
        return Vec\map($this->seatingTableRepository->findInPlan($plan), static fn (SeatingTable $table): string => $table->getNameKey());
    }

    /** @return list<PresentItem> the tables, rows and single seats */
    public function present(SeatingPlan $plan): array
    {
        return Vec\map($this->seatingPlanEditor->furniture($plan), static fn (SeatingTable|SeatingRow|SeatingSeat $item): PresentItem => new PresentItem($item, FloorBody::of($item), $item instanceof SeatingRow ? $item->getLabel() : $item->getName()));
    }

    /** @return array<string, list<PresentItem>> the features by kind */
    public function features(SeatingPlan $plan): array
    {
        $byKind = [];

        foreach ($this->seatingFeatureRepository->findInPlan($plan) as $feature) {
            $byKind[$feature->getKind()->value][] = new PresentItem($feature, FloorBody::of($feature), $this->seatingRules->featureCalled($feature));
        }

        return $byKind;
    }

    /**
     * @param list<PresentItem> $present
     * @param list<FloorBody>   $placed  what the same plan already put down
     */
    public function settle(ReadItem $read, SeatingPlan $plan, array $present, array $placed): ReadItem|LeftOut
    {
        $box = $read->body->box();
        $halfX = ($box['x1'] - $box['x0']) / 2;
        $halfY = ($box['y1'] - $box['y0']) / 2;
        $tooBig = $halfX * 2 > $plan->getWidthCm() + 1 || $halfY * 2 > $plan->getLengthCm() + 1;

        if ($tooBig || self::through($read->top->box(), $plan) > ($read->isDoor() ? self::DOOR_BEYOND_WALL_CM : self::THROUGH_WALL_CM)) {
            return $read->leftOut(LeftOut::OUTSIDE);
        }

        $inside = $read->body->at(
            (int) Math\round(Math\minva(Math\maxva($read->body->x, $halfX), $plan->getWidthCm() - $halfX)),
            (int) Math\round(Math\minva(Math\maxva($read->body->y, $halfY), $plan->getLengthCm() - $halfY)),
        );
        $under = $this->under($inside, $present);

        if (null !== $under) {
            return $read->leftOut(LeftOut::OVERLAPS, ['{name}' => $under->name]);
        }

        $bodies = Vec\map($present, static fn (PresentItem $item): FloorBody => $item->body);

        foreach (self::around() as [$dx, $dy]) {
            $there = $inside->at((int) $inside->x + $dx, (int) $inside->y + $dy);

            if (self::stands($there, $plan) && !Iter\any([...$placed, ...$bodies], $there->overlaps(...))) {
                return $read->movedTo($there);
            }
        }

        return $read->leftOut(LeftOut::OVERLAPS_ON_PLAN);
    }

    /** @param list<PresentItem> $present */
    public function under(FloorBody $body, array $present): ?PresentItem
    {
        return Iter\search($present, static fn (PresentItem $item): bool => $body->overlaps($item->body));
    }

    public static function stands(FloorBody $body, SeatingPlan $plan): bool
    {
        return FloorGeometry::inside($body->box(), $plan->getWidthCm(), $plan->getLengthCm());
    }

    /** @param array{x0: float, y0: float, x1: float, y1: float} $box */
    private static function through(array $box, SeatingPlan $plan): float
    {
        return Math\maxva(-$box['x0'], -$box['y0'], $box['x1'] - $plan->getWidthCm(), $box['y1'] - $plan->getLengthCm());
    }

    /** @return list<array{int, int}> where it is, then the spots round it, nearest first */
    private static function around(): array
    {
        $steps = Vec\range(-self::MOVED_AT_MOST_CM, self::MOVED_AT_MOST_CM, self::STEP_CM);
        $spots = Vec\filter(
            Vec\flat_map($steps, static fn (int $dx): array => Vec\map($steps, static fn (int $dy): array => [$dx, $dy])),
            static fn (array $spot): bool => $spot[0] ** 2 + $spot[1] ** 2 <= self::MOVED_AT_MOST_CM ** 2,
        );

        return Vec\sort($spots, static fn (array $a, array $b): int => $a[0] ** 2 + $a[1] ** 2 <=> $b[0] ** 2 + $b[1] ** 2);
    }
}
