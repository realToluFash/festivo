<?php

declare(strict_types=1);

namespace App\Domain\Messaging\Assistant;

use App\AI\Resource\AssistantResource;
use App\AI\Tool\ToolReach;
use App\AI\Tool\ToolScope;
use App\Domain\Messaging\GuestMessages\GuestMessageCounts;
use App\Enum\Permission;
use Symfony\Component\Uid\Uuid;

final readonly class MessageCountsLookup
{
    public function __construct(
        private ToolReach $toolReach,
        private GuestMessageCounts $guestMessageCounts,
    ) {
    }

    /**
     * Messages in numbers (sc-3992): never a message's text, a recipient or an address.
     *
     * @return array<string, mixed>
     */
    #[AssistantResource(uriTemplate: 'soirely://events/{eventId}/messages/counts', permission: Permission::MessagesRead, lookedAt: 'assistant.looked_at.message_counts')]
    public function readMessageCounts(ToolScope $scope, Uuid $eventId): array
    {
        return $this->guestMessageCounts->of($this->toolReach->event($scope, $eventId));
    }
}
