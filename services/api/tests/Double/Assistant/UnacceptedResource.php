<?php

declare(strict_types=1);

namespace App\Tests\Double\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Tool\ToolScope;
use App\Enum\Permission;
use Symfony\Component\Uid\Uuid;

/** A resource no context accepts, for the chat to refuse as it refuses a URI that matches nothing (sc-78). */
final class UnacceptedResource
{
    public static int $reads = 0;

    /** @return array<string, string> */
    #[AssistantResource(uriTemplate: 'soirely://test-things/{thingId}', permission: Permission::EventsRead, lookedAt: 'assistant.looked_at.event')]
    public function read(ToolScope $scope, Uuid $thingId): array
    {
        ++self::$reads;

        return ['thingId' => $thingId->toRfc4122()];
    }
}
