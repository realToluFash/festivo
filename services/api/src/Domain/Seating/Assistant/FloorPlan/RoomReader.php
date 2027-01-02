<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\AI\Tool\Proposal;
use App\AI\Tool\ProposalChecker;
use App\Domain\Seating\SeatingRules;
use App\Entity\Event;
use App\Entity\SeatingPlan;
use App\Entity\SeatingTable;
use App\Locale\NameNormaliser;
use App\Locale\VisibleText;
use Psl\Iter;
use Psl\Type;
use Psl\Vec;

/** Lays what the model read off the picture in the room as it stands, names each table, and takes out what does not fit, with the reason (sc-3996). */
final readonly class RoomReader
{
    public function __construct(
        private RoomFloor $roomFloor,
        private PlanReader $planReader,
        private SeatingRules $seatingRules,
    ) {
    }

    /**
     * @param list<mixed>                      $walls
     * @param list<mixed>                      $tables
     * @param list<mixed>                      $features
     * @param list<PresentItem>                $present  the tables, rows and seats already in the room
     * @param array<string, list<PresentItem>> $alike    the features already in it, by kind
     * @param list<string>                     $taken    the keys of the names its tables have
     */
    public function read(array $walls, array $tables, array $features, Event $event, SeatingPlan $plan, array $present, array $alike, array $taken): Proposal
    {
        $scale = Type\shape([Type\num(), Type\num(), Type\num(), Type\num()])->matches($walls) ? PlanScale::of((float) $walls[0], (float) $walls[1], (float) $walls[2], (float) $walls[3], $plan->getWidthCm(), $plan->getLengthCm()) : null;

        if (null === $scale) {
            return new Proposal([], Vec\map([...$tables, ...$features], static fn (mixed $part): array => ['part' => $part, 'reason' => ProposalChecker::INCOMPLETE]));
        }

        $placed = [];
        $leftOut = [];
        $kept = [];

        foreach ($tables as $drawn) {
            $read = $this->planReader->table($drawn, $scale, $event);
            $settled = $read instanceof ReadItem ? $this->roomFloor->settle($read, $plan, $present, $placed) : $read;

            if ($settled instanceof LeftOut) {
                $leftOut[] = $settled->written();
            } else {
                $placed[] = $settled->body;
                $kept[] = $settled;
            }
        }

        $names = $this->names($kept, $taken);
        $parts = Vec\map_with_key($kept, static fn (int $at, ReadItem $table): array => $table->part($event, $at + 1, $names[$at]));

        foreach ($features as $drawn) {
            $read = $this->planReader->feature($drawn, $scale, $plan);
            $settled = $read instanceof ReadItem ? $this->roomFloor->settle($read, $plan, [...$present, ...$alike[$read->kind] ?? []], $placed) : $read;

            if ($settled instanceof LeftOut) {
                $leftOut[] = $settled->written();
            } else {
                $parts[] = $settled->part($event, Iter\count($parts) + 1, $settled->label);
            }
        }

        return new Proposal($parts, $leftOut);
    }

    /**
     * @param list<ReadItem> $tables
     * @param list<string>   $taken
     *
     * @return array<int, string> each table's own label first, then the next free default for the rest, so a default never takes a name the plan gives to a later table
     */
    private function names(array $tables, array $taken): array
    {
        $names = [];

        foreach ($tables as $at => $table) {
            $key = NameNormaliser::key($table->label);

            if ('' !== $key && !VisibleText::tooLong($table->label, SeatingTable::NAME_MAXIMUM) && !Iter\contains($taken, $key)) {
                $names[$at] = $table->label;
                $taken[] = $key;
            }
        }

        foreach ($tables as $at => $_) {
            if (!isset($names[$at])) {
                $next = $this->seatingRules->nextTableName($taken);
                $names[$at] = $next['name'];
                $taken[] = $next['nameKey'];
            }
        }

        return $names;
    }
}
