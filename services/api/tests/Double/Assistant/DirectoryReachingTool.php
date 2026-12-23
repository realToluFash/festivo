<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Tool\AssistantTool;
use App\AI\Tool\ToolScope;
use App\Enum\Permission;
use App\Enum\ToolAccess;
use App\Http\Access\Interfaces\EventDirectoryInterface;
use Symfony\Component\Uid\Uuid;

/** A tool that asks the access layer's directory about an id instead of going through `ToolReach`, for the declaration test to catch. */
final readonly class DirectoryReachingTool
{
    public function __construct(private EventDirectoryInterface $eventDirectory)
    {
    }

    /** @return array<string, ?string> */
    #[AssistantTool(name: 'test_reach_past', description: 'Names the event’s organisation.', access: ToolAccess::Read, permission: Permission::EventsRead)]
    public function organisationOf(ToolScope $scope, Uuid $eventId): array
    {
        return ['organisationId' => $this->eventDirectory->organisationOf($eventId)?->toRfc4122()];
    }
}
