<?php

declare(strict_types=1);

namespace App\AI\Model;

use App\Enum\AssistantContext;
use App\Enum\TurnRole;
use Symfony\Component\Uid\Uuid;

final readonly class Ask
{
    /**
     * @param list<Turn>           $conversation    oldest first
     * @param list<ToolDefinition> $tools           what the client can run
     * @param string               $locale          the resolved request locale
     * @param ?string              $resourceContext the prompt's section on what the organiser is looking at, as the server read it
     * @param list<string>         $resources       the URIs it was read from
     * @param ?string              $sessionId       the client's handle for this conversation
     * @param ?Uuid                $organisationId  the organisation the turn concerned
     * @param ?Uuid                $eventId         the event the turn concerned, when it was about one
     */
    public function __construct(
        public AssistantContext $context,
        public array $conversation,
        public array $tools = [],
        public string $locale = 'en',
        public ?string $resourceContext = null,
        public ?string $sessionId = null,
        public ?Uuid $organisationId = null,
        public ?Uuid $eventId = null,
        public array $resources = [],
    ) {
    }

    public function lastUserMessage(): ?string
    {
        foreach (\array_reverse($this->conversation) as $turn) {
            if (TurnRole::User === $turn->role) {
                return $turn->text;
            }
        }

        return null;
    }
}
