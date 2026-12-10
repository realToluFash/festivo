<?php

declare(strict_types=1);

namespace App\Domain\Event\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Resource\ResourceContent;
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

    /** Labelled "the event's details" on its own chat, and by its name on its organisation's, where several may be read (sc-3984). */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}', permission: Permission::EventsRead, lookedAt: 'assistant.looked_at.event')]
    public function readEvent(ToolScope $scope, Uuid $eventId): ResourceContent
    {
        $event = $this->getEvent($scope, $eventId);

        return null === $scope->eventId
            ? new ResourceContent($event, 'assistant.looked_at.event_named', ['{name}' => $event['name'] ?? ''])
            : new ResourceContent($event);
    }
}
