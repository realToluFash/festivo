<?php

declare(strict_types=1);

namespace App\Domain\Service\Model;

/** Which tables a fire is for (sc-4009): all of them when neither is set, a section's, or the tables chosen by key. */
final readonly class FireScope
{
    /** @param ?list<string> $tables */
    public function __construct(
        public ?string $section = null,
        public ?array $tables = null,
    ) {
    }
}
