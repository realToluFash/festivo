<?php

declare(strict_types=1);

namespace App\AI\Tool;

use App\Entity\AssistantToolCall;
use App\Enum\Actor;
use App\Enum\ToolCallOutcome;
use Doctrine\ORM\EntityManagerInterface;
use Psl\Str;

final readonly class ToolCallRecorder
{
    public function __construct(private EntityManagerInterface $entityManager)
    {
    }

    /** @param array<string, mixed> $arguments */
    public function record(ToolScope $scope, string $sessionId, string $callId, string $tool, array $arguments, ToolCallOutcome $outcome): void
    {
        $this->entityManager->persist(new AssistantToolCall(
            actorType: Actor::User,
            actorId: $scope->user->getId(),
            sessionId: Str\slice($sessionId, 0, 64),
            callId: Str\slice($callId, 0, 128),
            organisationId: $scope->organisationId,
            eventId: $scope->eventId,
            tool: Str\slice($tool, 0, 80),
            arguments: $arguments,
            outcome: $outcome,
        ));
        $this->entityManager->flush();
    }
}
