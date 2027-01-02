<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Tool\AssistantTool;
use App\AI\Tool\Proposal;
use App\Enum\Permission;
use App\Enum\ProposalField;
use App\Enum\ToolAccess;

/** A propose tool that names no context, which the registry refuses (sc-77). It is not a service: the suite's own registry would fail on it. */
final readonly class ContextlessProposingTool
{
    #[AssistantTool(
        name: 'test_propose_anywhere',
        description: 'Proposes a new name, in no context.',
        access: ToolAccess::Propose,
        permission: Permission::EventsManage,
        proposes: ['name' => ProposalField::Text],
    )]
    public function proposeAnywhere(): Proposal
    {
        return new Proposal();
    }
}
