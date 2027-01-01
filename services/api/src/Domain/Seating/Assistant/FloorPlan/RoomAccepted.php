<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

use App\Entity\SeatingFeature;
use App\Entity\SeatingTable;

/** What one Accept did: the items it added, by the key each had in the proposal, and those it refused alone, each with its reason in words. */
final readonly class RoomAccepted
{
    /**
     * @param array<string, SeatingTable|SeatingFeature> $added
     * @param array<string, string>                      $refused
     */
    public function __construct(
        public array $added,
        public array $refused,
    ) {
    }
}
