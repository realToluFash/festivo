<?php

declare(strict_types=1);

namespace App\AI\Evaluation;

/** One question of a context's evaluation set: what the organiser asks, in which language, about which fixture, and what the answer must be. */
final readonly class Question
{
    /** @param list<Property> $properties */
    public function __construct(
        public string $id,
        public string $fixture,
        public string $locale,
        public string $ask,
        public array $properties,
    ) {
    }
}
