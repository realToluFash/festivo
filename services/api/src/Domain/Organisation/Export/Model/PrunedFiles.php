<?php

declare(strict_types=1);

namespace App\Domain\Organisation\Export\Model;

final readonly class PrunedFiles
{
    public function __construct(
        public int $deleted = 0,
        public int $kept = 0,
        public int $refused = 0,
        public bool $listed = true,
    ) {
    }
}
