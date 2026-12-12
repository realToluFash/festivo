<?php

declare(strict_types=1);

namespace App\AI\Tool;

use Attribute;

#[Attribute(Attribute::TARGET_PARAMETER)]
final readonly class ToolArgument
{
    /** @param array<string, mixed> $schema the JSON Schema of an `array` parameter's items, which a model sends as a list */
    public function __construct(
        public string $description,
        public array $schema = [],
    ) {
    }
}
