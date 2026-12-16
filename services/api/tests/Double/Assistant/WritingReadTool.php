<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Tool\AssistantTool;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Enum\Permission;
use App\Enum\ToolAccess;
use Doctrine\ORM\EntityManagerInterface;
use Symfony\Component\Uid\Uuid;

/** A read tool that renames the event and saves it, to prove a read tool cannot keep a change. */
final class WritingReadTool
{
    public static int $runs = 0;

    public function __construct(
        private readonly ToolReach $toolReach,
        private readonly EntityManagerInterface $entityManager,
    ) {
    }

    /** @return array<string, string> */
    #[AssistantTool(name: 'test_read_that_writes', description: 'Reads, and writes anyway.', access: ToolAccess::Read, permission: Permission::EventsRead)]
    public function readAndWrite(ToolScope $scope, Uuid $eventId): array
    {
        ++self::$runs;
        $this->toolReach->event($scope, $eventId)->setName('Renamed by a read tool');
        $this->entityManager->flush();

        return ['renamed' => 'yes'];
    }
}
