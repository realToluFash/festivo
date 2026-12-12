<?php

declare(strict_types=1);

namespace App\AI\Tool;

use Attribute;

#[Attribute(Attribute::TARGET_PARAMETER)]
final readonly class ToolArgument
{
    public function __construct(public string $description)
    {
    }
}
