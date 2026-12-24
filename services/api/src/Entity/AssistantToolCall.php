<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\Actor;
use App\Enum\ToolCallOutcome;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

/** One call to a server-side assistant tool, traced to the answer that asked for it by its session and call id (sc-79). */
#[ORM\Entity]
#[ORM\Table(name: 'assistant_tool_calls')]
#[ORM\Index(name: 'idx_assistant_tool_call_occurred', columns: ['occurred_at'])]
#[ORM\Index(name: 'idx_assistant_tool_call_actor', columns: ['actor_type', 'actor_id'])]
#[ORM\Index(name: 'idx_assistant_tool_call_session', columns: ['session_id', 'call_id'])]
#[ORM\Index(name: 'idx_assistant_tool_call_organisation', columns: ['organisation_id'])]
#[ORM\Index(name: 'idx_assistant_tool_call_event', columns: ['event_id'])]
class AssistantToolCall
{
    #[ORM\Id]
    #[ORM\Column(type: 'uuid')]
    private Uuid $id;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE)]
    private DateTimeImmutable $occurredAt;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: Actor::class)]
    private Actor $actorType;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $actorId;

    #[ORM\Column(type: Types::STRING, length: 64)]
    private string $sessionId;

    #[ORM\Column(type: Types::STRING, length: 128)]
    private string $callId;

    /** Bare ids, as on an interaction: the row outlives its event and goes with its organisation's purge. */
    #[ORM\Column(type: 'uuid')]
    private Uuid $organisationId;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $eventId;

    #[ORM\Column(type: Types::STRING, length: 80)]
    private string $tool;

    /** @var array<string, mixed>|null */
    #[ORM\Column(type: Types::JSON, nullable: true)]
    private ?array $arguments;

    #[ORM\Column(type: Types::STRING, length: 20, enumType: ToolCallOutcome::class)]
    private ToolCallOutcome $outcome;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $argumentsErasedAt = null;

    /** @param array<string, mixed> $arguments */
    public function __construct(
        Actor $actorType,
        ?Uuid $actorId,
        string $sessionId,
        string $callId,
        Uuid $organisationId,
        ?Uuid $eventId,
        string $tool,
        array $arguments,
        ToolCallOutcome $outcome,
    ) {
        $this->id = Uuid::v7();
        $this->occurredAt = new DateTimeImmutable();
        $this->actorType = $actorType;
        $this->actorId = $actorId;
        $this->sessionId = $sessionId;
        $this->callId = $callId;
        $this->organisationId = $organisationId;
        $this->eventId = $eventId;
        $this->tool = $tool;
        $this->arguments = $arguments;
        $this->outcome = $outcome;
    }

    public function getId(): Uuid
    {
        return $this->id;
    }

    public function getOccurredAt(): DateTimeImmutable
    {
        return $this->occurredAt;
    }

    public function getActorType(): Actor
    {
        return $this->actorType;
    }

    public function getActorId(): ?Uuid
    {
        return $this->actorId;
    }

    public function getSessionId(): string
    {
        return $this->sessionId;
    }

    public function getCallId(): string
    {
        return $this->callId;
    }

    public function getOrganisationId(): Uuid
    {
        return $this->organisationId;
    }

    public function getEventId(): ?Uuid
    {
        return $this->eventId;
    }

    public function getTool(): string
    {
        return $this->tool;
    }

    /** @return array<string, mixed>|null null once erased */
    public function getArguments(): ?array
    {
        return $this->arguments;
    }

    public function getOutcome(): ToolCallOutcome
    {
        return $this->outcome;
    }

    public function getArgumentsErasedAt(): ?DateTimeImmutable
    {
        return $this->argumentsErasedAt;
    }
}
