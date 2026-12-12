<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Tool\AssistantTool;
use App\AI\Tool\ToolContext;
use App\Enum\AssistantContext;
use App\Enum\Permission;
use App\Enum\ToolAccess;

/** Read tools only the suite has (sc-77): one in its class's context, and one that names a context of its own beside it. */
#[ToolContext(AssistantContext::Organiser)]
final readonly class ContextedTools
{
    /** @return array<string, string> */
    #[AssistantTool(name: 'test_in_class_context', description: 'Reads nothing, in its class’s context.', access: ToolAccess::Read, permission: Permission::EventsRead)]
    public function inClassContext(): array
    {
        return [];
    }

    /** @return array<string, string> */
    #[ToolContext(AssistantContext::EnquiryEvent)]
    #[AssistantTool(name: 'test_in_own_context', description: 'Reads nothing, in its own context and its class’s.', access: ToolAccess::Read, permission: Permission::EventsRead)]
    public function inOwnContext(): array
    {
        return [];
    }
}
