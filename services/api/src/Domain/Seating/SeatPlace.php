<?php

declare(strict_types=1);

namespace App\Domain\Seating;

use App\Entity\SeatAssignment;
use App\Entity\SeatingRow;
use App\Entity\SeatingTable;

final class SeatPlace
{
    /** @return array<string, mixed> */
    public static function of(SeatAssignment $assignment, bool $withTableChair = false): array
    {
        $place = $assignment->getPlace();
        $section = $place->getSection()?->getName();

        return match (true) {
            $place instanceof SeatingTable => [
                'kind' => 'table',
                'name' => $place->getName(),
                ...$withTableChair ? ['seat' => $assignment->getSeat()] : [],
                'section' => $section,
            ],
            $place instanceof SeatingRow => ['kind' => 'row', 'name' => $place->getLabel(), 'seat' => $assignment->getSeat(), 'section' => $section],
            default => ['kind' => 'seat', 'name' => $place->getName(), 'section' => $section],
        };
    }
}
