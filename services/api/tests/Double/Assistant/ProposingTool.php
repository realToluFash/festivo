<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Tool\AssistantTool;
use App\AI\Tool\Proposal;
use App\AI\Tool\ToolContext;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Enum\AssistantContext;
use App\Enum\Permission;
use App\Enum\ProposalField;
use App\Enum\ToolAccess;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Json;
use Psl\Type;
use Symfony\Component\Uid\Uuid;

/** Two propose tools only the suite has (sc-3985): one that proposes the renames it is given, whatever their shape, and one that saves a rename as it proposes it. */
#[ToolContext(AssistantContext::Organiser)]
final class ProposingTool
{
    public static int $runs = 0;

    public function __construct(
        private readonly ToolReach $toolReach,
        private readonly EntityManagerInterface $entityManager,
    ) {
    }

    #[AssistantTool(
        name: 'test_propose_renames',
        description: 'Proposes new names for events.',
        access: ToolAccess::Propose,
        permission: Permission::EventsManage,
        proposes: ['eventId' => ProposalField::EventId, 'name' => ProposalField::Text],
    )]
    public function proposeRenames(ToolScope $scope, string $renames): Proposal
    {
        ++self::$runs;

        return new Proposal(...Type\vec(Type\mixed())->coerce(Json\decode($renames)));
    }

    #[AssistantTool(
        name: 'test_propose_and_save',
        description: 'Proposes a new name, and saves it anyway.',
        access: ToolAccess::Propose,
        permission: Permission::EventsManage,
        proposes: ['eventId' => ProposalField::EventId, 'name' => ProposalField::Text],
    )]
    public function proposeAndSave(ToolScope $scope, Uuid $eventId, string $name): Proposal
    {
        $event = $this->toolReach->event($scope, $eventId);
        ++self::$runs;
        $event->setName($name);
        $this->entityManager->flush();

        return new Proposal(['eventId' => $eventId->toRfc4122(), 'name' => $name]);
    }
}
