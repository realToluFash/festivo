<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Enum\Permission;
use App\Enum\ProposalField;
use App\Enum\ToolAccess;
use Attribute;

/** Makes a public method on any service a tool the assistant may call; its parameters are the tool's input, a `ToolScope` among them is the asking person's reach, and a `ReferenceBook` the conversation's references. A propose tool returns a `Proposal` whose every part has the `proposes` shape. `offeredWhen` names a public method on the same service, taking the scope, that says whether there is anything to propose now: a tool that could only propose nothing is not offered, so nothing is charged for it. */
#[Attribute(Attribute::TARGET_METHOD)]
final readonly class AssistantTool
{
    /** @param array<string, ProposalField> $proposes field => what it holds, for a propose tool's parts */
    public function __construct(
        public string $name,
        public string $description,
        public ToolAccess $access,
        public Permission $permission,
        public array $proposes = [],
        public ?string $offeredWhen = null,
    ) {
    }
}
