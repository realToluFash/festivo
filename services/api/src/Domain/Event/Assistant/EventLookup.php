<?php

declare(strict_types=1);

namespace App\Domain\Event\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Tool\AssistantTool;
use App\AI\Tool\ToolArgument;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Enum\Permission;
use App\Enum\ToolAccess;
use Symfony\Component\Uid\Uuid;

final readonly class EventLookup
{
    public function __construct(
        private ToolReach $toolReach,
        private EventMapper $eventMapper,
    ) {
    }

    /** @return array<string, ?string> */
    #[AssistantTool(
        name: 'get_event',
        description: 'The event’s name, type, status, start and end with its time zone, currency, venue name, city and country, and the day replies are due.',
        access: ToolAccess::Read,
        permission: Permission::EventsRead,
    )]
    public function getEvent(ToolScope $scope, #[ToolArgument('The event’s id.')] Uuid $eventId): array
    {
        return $this->eventMapper->map($this->toolReach->event($scope, $eventId));
    }

    /** @return array<string, ?string> */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}', permission: Permission::EventsRead)]
    public function readEvent(ToolScope $scope, Uuid $eventId): array
    {
        return $this->eventMapper->map($this->toolReach->event($scope, $eventId));
    }
}
