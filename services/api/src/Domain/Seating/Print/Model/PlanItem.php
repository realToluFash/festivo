<?php

declare(strict_types=1);

namespace App\Domain\Seating\Print\Model;

use App\Enum\TableShape;

/** A table, row or single seat as the crowded sheet keys it: its own name and the name the key lists, its section, where it stands in centimetres, its top, and its chairs from its centre before it turns. */
final readonly class PlanItem
{
    /** @param list<Point> $chairs */
    public function __construct(
        public string $id,
        public ?TableShape $shape,
        public string $own,
        public string $name,
        public ?string $section,
        public float $x,
        public float $y,
        public int $rotation,
        public int $widthCm,
        public int $lengthCm,
        public array $chairs,
        public string $count,
        public bool $row = false,
    ) {
    }

    public function isTable(): bool
    {
        return null !== $this->shape;
    }
}
