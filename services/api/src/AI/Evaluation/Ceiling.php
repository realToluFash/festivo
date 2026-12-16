<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

/** What a run may spend in USD, the story's ceiling less what its earlier runs spent, and the factor the first questions' cost is projected by (sc-141594). */
final readonly class Ceiling
{
    public function __construct(
        public float $usd,
        public ?float $project = null,
    ) {
    }
}
