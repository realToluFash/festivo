<?php

declare(strict_types=1);

namespace App\Entity;

use App\Enum\Actor;
use App\Enum\ProposalOutcome;
use DateTimeImmutable;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Symfony\Component\Uid\Uuid;

#[ORM\Entity]
#[ORM\Table(name: 'assistant_interactions')]
#[ORM\Index(name: 'idx_assistant_occurred', columns: ['occurred_at'])]
#[ORM\Index(name: 'idx_assistant_actor', columns: ['actor_type', 'actor_id'])]
#[ORM\Index(name: 'idx_assistant_session', columns: ['session_id'])]
#[ORM\Index(name: 'idx_assistant_feature', columns: ['usage_feature', 'occurred_at'])]
#[ORM\Index(name: 'idx_assistant_organisation', columns: ['organisation_id'])]
#[ORM\Index(name: 'idx_assistant_event', columns: ['event_id'])]
class AssistantInteraction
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

    #[ORM\Column(type: Types::STRING, length: 720, nullable: true)]
    private ?string $actorLabel;

    #[ORM\Column(type: Types::STRING, length: 64, nullable: true)]
    private ?string $sessionId;

    /** Bare ids, not relations: the row outlives the event it concerned, for the meter, and goes with the organisation's purge (sc-207056). */
    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $organisationId;

    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $eventId;

    #[ORM\Column(type: Types::STRING, length: 40)]
    private string $context;

    #[ORM\Column(type: Types::STRING, length: 60)]
    private string $usageFeature;

    /** Null for a turn refused before any provider was asked (sc-3991). */
    #[ORM\Column(type: Types::STRING, length: 40, nullable: true)]
    private ?string $provider;

    /** The model that took the turn last: the one that answered, or the one whose failure the person was shown. */
    #[ORM\Column(type: Types::STRING, length: 80, nullable: true)]
    private ?string $model;

    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $fellBack;

    #[ORM\Column(type: Types::STRING, length: 8)]
    private string $locale;

    #[ORM\Column(type: Types::STRING, length: 20)]
    private string $outcome;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $systemPrompt;

    /** SHA-256 of the context's prompt files as sent; the erasure keeps it, and turns recorded before sc-3986 have none. */
    #[ORM\Column(type: Types::STRING, length: 64, nullable: true, options: ['fixed' => true])]
    private ?string $promptVersion;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $userPrompt;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $resourceContext;

    /** @var list<string> */
    #[ORM\Column(type: Types::JSON)]
    private array $toolsOffered;

    /** @var list<string> the resource URIs the turn named, read into `resourceContext` (sc-78) */
    #[ORM\Column(type: Types::JSON)]
    private array $resources;

    #[ORM\Column(type: Types::STRING, length: 80, nullable: true)]
    private ?string $toolCalled;

    /** What a call to the server's tools must carry to be run (sc-79). */
    #[ORM\Column(type: Types::STRING, length: 128, nullable: true)]
    private ?string $toolCallId;

    #[ORM\Column(type: Types::TEXT, nullable: true)]
    private ?string $response;

    #[ORM\Column(type: Types::INTEGER)]
    private int $inputTokens;

    #[ORM\Column(type: Types::INTEGER)]
    private int $outputTokens;

    /** Anthropic's names: the prompt written to its cache and read from it, billed apart from `inputTokens` (sc-80924). */
    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $cacheCreationInputTokens;

    #[ORM\Column(type: Types::INTEGER, options: ['default' => 0])]
    private int $cacheReadInputTokens;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $textErasedAt = null;

    /** Whether a propose call this turn asked for returned a proposal that was charged (sc-3989). */
    #[ORM\Column(type: Types::BOOLEAN, options: ['default' => false])]
    private bool $deliveredProposal = false;

    /** The usage record the delivered proposal was charged on; a bare id, as the row outlives it. */
    #[ORM\Column(type: 'uuid', nullable: true)]
    private ?Uuid $usageRecordId = null;

    #[ORM\Column(type: Types::STRING, length: 20, nullable: true, enumType: ProposalOutcome::class)]
    private ?ProposalOutcome $proposalOutcome = null;

    #[ORM\Column(type: Types::DATETIME_IMMUTABLE, nullable: true)]
    private ?DateTimeImmutable $proposalOutcomeAt = null;

    /**
     * @param list<string> $toolsOffered
     * @param list<string> $resources
     */
    public function __construct(
        Actor $actorType,
        ?Uuid $actorId,
        ?string $actorLabel,
        ?string $sessionId,
        ?Uuid $organisationId,
        ?Uuid $eventId,
        string $context,
        string $usageFeature,
        ?string $provider,
        ?string $model,
        string $locale,
        string $outcome,
        ?string $systemPrompt,
        ?string $userPrompt,
        ?string $resourceContext,
        array $toolsOffered,
        ?string $toolCalled = null,
        ?string $toolCallId = null,
        ?string $response = null,
        int $inputTokens = 0,
        int $outputTokens = 0,
        array $resources = [],
        int $cacheCreationInputTokens = 0,
        int $cacheReadInputTokens = 0,
        ?string $promptVersion = null,
        bool $fellBack = false,
    ) {
        $this->id = Uuid::v7();
        $this->occurredAt = new DateTimeImmutable();
        $this->actorType = $actorType;
        $this->actorId = $actorId;
        $this->actorLabel = $actorLabel;
        $this->sessionId = $sessionId;
        $this->organisationId = $organisationId;
        $this->eventId = $eventId;
        $this->context = $context;
        $this->usageFeature = $usageFeature;
        $this->provider = $provider;
        $this->model = $model;
        $this->fellBack = $fellBack;
        $this->locale = $locale;
        $this->outcome = $outcome;
        $this->systemPrompt = $systemPrompt;
        $this->promptVersion = $promptVersion;
        $this->userPrompt = $userPrompt;
        $this->resourceContext = $resourceContext;
        $this->toolsOffered = $toolsOffered;
        $this->resources = $resources;
        $this->toolCalled = $toolCalled;
        $this->toolCallId = $toolCallId;
        $this->response = $response;
        $this->inputTokens = $inputTokens;
        $this->outputTokens = $outputTokens;
        $this->cacheCreationInputTokens = $cacheCreationInputTokens;
        $this->cacheReadInputTokens = $cacheReadInputTokens;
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

    public function getSessionId(): ?string
    {
        return $this->sessionId;
    }

    public function getOrganisationId(): ?Uuid
    {
        return $this->organisationId;
    }

    public function getEventId(): ?Uuid
    {
        return $this->eventId;
    }

    public function getContext(): string
    {
        return $this->context;
    }

    public function getUsageFeature(): string
    {
        return $this->usageFeature;
    }

    public function getProvider(): ?string
    {
        return $this->provider;
    }

    public function getModel(): ?string
    {
        return $this->model;
    }

    public function fellBack(): bool
    {
        return $this->fellBack;
    }

    public function getLocale(): string
    {
        return $this->locale;
    }

    public function getOutcome(): string
    {
        return $this->outcome;
    }

    public function getSystemPrompt(): ?string
    {
        return $this->systemPrompt;
    }

    public function getPromptVersion(): ?string
    {
        return $this->promptVersion;
    }

    public function getUserPrompt(): ?string
    {
        return $this->userPrompt;
    }

    public function getResourceContext(): ?string
    {
        return $this->resourceContext;
    }

    /** @return list<string> */
    public function getToolsOffered(): array
    {
        return $this->toolsOffered;
    }

    /** @return list<string> */
    public function getResources(): array
    {
        return $this->resources;
    }

    public function getToolCalled(): ?string
    {
        return $this->toolCalled;
    }

    public function getToolCallId(): ?string
    {
        return $this->toolCallId;
    }

    public function getResponse(): ?string
    {
        return $this->response;
    }

    public function getInputTokens(): int
    {
        return $this->inputTokens;
    }

    public function getOutputTokens(): int
    {
        return $this->outputTokens;
    }

    public function getCacheCreationInputTokens(): int
    {
        return $this->cacheCreationInputTokens;
    }

    public function getCacheReadInputTokens(): int
    {
        return $this->cacheReadInputTokens;
    }

    public function getTextErasedAt(): ?DateTimeImmutable
    {
        return $this->textErasedAt;
    }

    public function delivered(Uuid $usageRecordId): void
    {
        $this->deliveredProposal = true;
        $this->usageRecordId = $usageRecordId;
    }

    public function hasDeliveredProposal(): bool
    {
        return $this->deliveredProposal;
    }

    public function getUsageRecordId(): ?Uuid
    {
        return $this->usageRecordId;
    }

    /** A later outcome replaces an earlier one: the last thing that happened to the proposal is what counts. */
    public function resolve(ProposalOutcome $outcome, DateTimeImmutable $at): void
    {
        $this->proposalOutcome = $outcome;
        $this->proposalOutcomeAt = $at;
    }

    public function getProposalOutcome(): ?ProposalOutcome
    {
        return $this->proposalOutcome;
    }

    public function getProposalOutcomeAt(): ?DateTimeImmutable
    {
        return $this->proposalOutcomeAt;
    }
}
