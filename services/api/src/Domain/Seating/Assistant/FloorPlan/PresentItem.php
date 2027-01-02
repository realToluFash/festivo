<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\Entity\SeatingFeature;
use App\Entity\SeatingRow;
use App\Entity\SeatingSeat;
use App\Entity\SeatingTable;

/** Something already in the room, with the floor it covers and what a person calls it. */
final readonly class PresentItem
{
    public function __construct(
        public SeatingTable|SeatingRow|SeatingSeat|SeatingFeature $item,
        public FloorBody $body,
        public string $name,
    ) {
    }
}
