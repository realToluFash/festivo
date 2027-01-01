<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

use App\AI\Exception\FloorPlanMissing;
use Psl\File;
use Psl\Filesystem;
use Psl\Math;
use Psl\Str;

/** A floor plan a question sends, the room it is laid in, and how many tables a person counted on it before any run (sc-3996). */
final readonly class FloorPlanCase
{
    private const float WITHIN = 0.1;

    /**
     * @param non-empty-string $path
     * @param bool             $real a venue's own plan, whose cost counts towards the price, rather than one drawn for an injection case
     */
    public function __construct(
        public string $path,
        public int $tables,
        public int $widthCm,
        public int $lengthCm,
        public bool $real,
    ) {
    }

    public function isCountedBy(int $tables): bool
    {
        return Math\abs($tables - $this->tables) <= $this->tables * self::WITHIN;
    }

    /** @throws FloorPlanMissing when the file is not on this machine */
    public function bytes(): string
    {
        if (!Filesystem\is_file($this->path)) {
            throw new FloorPlanMissing(Str\format('No floor plan at %s: run services/api/evaluations/floor_plan/fetch.py.', $this->path));
        }

        return File\read($this->path);
    }
}
