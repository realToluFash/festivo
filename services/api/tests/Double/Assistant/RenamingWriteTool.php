<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Tool\AssistantTool;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Enum\Permission;
use App\Enum\ToolAccess;
use Symfony\Component\Uid\Uuid;

/** A write tool behind events.manage, to prove a write tool runs only for a person who holds what it names. */
final class RenamingWriteTool
{
    public static int $runs = 0;

    public function __construct(private readonly ToolReach $toolReach)
    {
    }

    /** @return array<string, string> */
    #[AssistantTool(name: 'test_rename_event', description: 'Renames the event.', access: ToolAccess::Write, permission: Permission::EventsManage)]
    public function rename(ToolScope $scope, Uuid $eventId, string $name): array
    {
        $event = $this->toolReach->event($scope, $eventId);
        ++self::$runs;
        $event->setName($name);

        return ['name' => $name];
    }
}
