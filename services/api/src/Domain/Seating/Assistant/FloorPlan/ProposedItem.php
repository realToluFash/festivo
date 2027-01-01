<?php

declare(strict_types=1);

namespace App\Domain\Seating\Assistant\FloorPlan;

/** One item of the proposal as the client sends it back to be added: whatever it says is held to the room editor's rules again. */
final readonly class ProposedItem
{
    public function __construct(
        public string $key,
        public bool $isTable,
        public string $kind,
        public string $shape,
        public string $name,
        public int $seats,
        public int $widthCm,
        public int $lengthCm,
        public int $rotation,
        public int $xCm,
        public int $yCm,
    ) {
    }
}
