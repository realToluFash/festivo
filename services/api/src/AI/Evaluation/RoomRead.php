<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

/** What the server proposes from a floor plan's reading, counted (sc-3996). */
final readonly class RoomRead
{
    /**
     * @param int                $overlaps pairs of a table and another table or a feature that cover the same floor
     * @param array<string, int> $leftOut  how many were left out, by reason
     */
    public function __construct(
        public int $tables,
        public int $features,
        public int $overlaps,
        public array $leftOut,
    ) {
    }
}
