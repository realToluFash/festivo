<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Enum\Permission;
use App\Enum\ToolAccess;
use Attribute;

/** Makes a public method on any service a tool the assistant may call; its parameters are the tool's input, and a `ToolScope` among them is the asking person's reach. */
#[Attribute(Attribute::TARGET_METHOD)]
final readonly class AssistantTool
{
    public function __construct(
        public string $name,
        public string $description,
        public ToolAccess $access,
        public Permission $permission,
    ) {
    }
}
