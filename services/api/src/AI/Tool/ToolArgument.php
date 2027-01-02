<?php

declare(strict_types=1);

namespace App\AI\Tool;

use Attribute;

#[Attribute(Attribute::TARGET_PARAMETER)]
final readonly class ToolArgument
{
    /** @param ?array<string, mixed> $items the JSON Schema of each item, which a list argument must give */
    public function __construct(
        public string $description,
        public ?array $items = null,
    ) {
    }
}
